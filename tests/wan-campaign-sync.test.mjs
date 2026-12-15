import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PREVIEW, MEDIA, buildCampaign, filesOf, eligibleOffer, latestWanOutput, previewBase, resumeCampaign, signedStorageUrl, syncCampaign } from '../scripts/wan-campaign-sync.mjs';

const validMediaHost = 'abcdefghijklmnopqrst.supabase.co';
const verified = {
  productId: 'redmi-buds-6-play', offerRef: 'e'.repeat(64), title: 'Redmi Buds 6 Play',
  price: { amount: 12999, currency: 'BRL', checkedAt: 1, source: 'test' },
  trust: { label: 'Teste', state: 'unknown' },
  affiliateUrl: 'https://example.com/affiliate', listingUrl: 'https://example.com/listing',
};
const sign = (kind, host = validMediaHost) =>
  'https://' + host + '/storage/v1/object/upload/sign/campaign-preview/id/' + MEDIA[kind].name + '?token=test-token';

test('CLI limita chamadas ao Preview e a URLs autenticadas de upload do Supabase', () => {
  assert.equal(previewBase(PREVIEW + '/'), PREVIEW);
  assert.throws(() => previewBase('https://meccartplace.pages.dev'));
  assert.equal(signedStorageUrl(sign('reel')), sign('reel'));
  assert.equal(signedStorageUrl(sign('reel'), 'https://' + validMediaHost), sign('reel'));
  assert.equal(signedStorageUrl(sign('reel'), 'https://differentproject.supabase.co'), '');
  for (const unsafe of [
    sign('reel', 'test.supabase.co.evil.invalid'), sign('reel', '127.0.0.1'),
    sign('reel').replace('upload/sign', 'public'),
    sign('reel').replace('https', 'http'), sign('reel').replace('?token=', '?wrong='),
    sign('reel') + '&token=duplicate',
  ]) assert.equal(signedStorageUrl(unsafe), '');
});

test('sincroniza mídia completa com conteúdo e hashes corretos, sem enviar a chave ao Storage', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mec-wan-api-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  for (const x of Object.values(MEDIA)) await fs.writeFile(path.join(dir, x.name), x.name);
  const calls = [];
  const fetchImpl = async (url, args) => {
    calls.push([url, args]);
    if (url.endsWith('/offers')) return Response.json({ offers: [verified] });
    if (url.endsWith('/uploads')) return Response.json({ id: '1', uploads: {
      feed: { uploaded: true }, reel: { url: sign('reel') }, story: { url: sign('story') },
    } });
    if (url.endsWith('/packages')) return Response.json({ id: '1', status: 'pending_review' });
    return new Response('', { status: 200 });
  };
  const config = { key: 'secret', fetchImpl };
  assert.deepEqual(await eligibleOffer({ productId: verified.productId }, config), verified);
  const data = { ...verified, dir, localRef: 'wan-' + 'a'.repeat(32), files: await filesOf(dir),
    igCaption: 'Texto com comissão.', whatsappCopy: 'Texto com comissão.' };
  assert.deepEqual(await syncCampaign(data, config), { id: '1', status: 'pending_review' });
  assert.equal(calls.length, 5);
  const upload = JSON.parse(calls[1][1].body);
  assert.deepEqual(upload.files, data.files);
  assert.ok(!('dir' in upload));
  assert.equal(calls[2][1].method, 'PUT');
  assert.equal(calls[2][1].headers['Content-Type'], 'video/mp4');
  assert.ok(!('x-sync-key' in calls[2][1].headers));
  assert.equal(calls[2][1].redirect, 'error');
  assert.equal(String(calls[2][1].body), 'reel.mp4');
  await fs.appendFile(path.join(dir, 'reel.mp4'), 'alterado');
  await assert.rejects(syncCampaign(data, config), /mudou/);
  assert.equal(calls.length, 5);
});

test('ensaio FFmpeg no disco: gera Feed, Reel e Story sem áudio e preserva origem', async t => {
  if (spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0) {
    t.skip('FFmpeg e ffprobe não estão no PATH.');
    return;
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mec-wan-real-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'redmi-fundo-wan_00001_.mp4');
  const fixture = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=90x160:rate=12',
    '-f', 'lavfi', '-i', 'sine=frequency=100', '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', input]);
  assert.equal(fixture.status, 0, String(fixture.stderr));
  const original = await fs.readFile(input);
  const manifest = path.join(dir, 'input.json');
  await fs.writeFile(manifest, JSON.stringify({ productId: verified.productId, title: 'Redmi Buds 6 Play', wanVideo: path.basename(input) }));
  assert.equal(await latestWanOutput(dir), input);
  const built = await buildCampaign(manifest, verified);
  const again = await buildCampaign(manifest, verified);
  assert.equal(again.dir, built.dir);
  const resumed = await resumeCampaign(built.dir);
  assert.equal(resumed.localRef, built.localRef);
  assert.deepEqual(resumed.files, built.files);
  assert.deepEqual(await fs.readFile(input), original);
  assert.ok(built.igCaption.includes('comissão'));
  assert.ok(built.whatsappCopy.endsWith(verified.affiliateUrl));
  for (const kind of Object.keys(MEDIA)) {
    assert.ok(built.files[kind].size <= MEDIA[kind].max);
    const output = path.join(built.dir, MEDIA[kind].name);
    const p = spawnSync('ffprobe', ['-v','error','-show_streams','-of','json',output]);
    const { streams } = JSON.parse(String(p.stdout));
    assert.equal(streams.length, 1);
    assert.equal(streams[0].width, 720);
    assert.equal(streams[0].height, 1280);
    if (kind !== 'feed') {
      assert.equal(streams[0].codec_name, 'h264');
      assert.equal(streams[0].pix_fmt, 'yuv420p');
      const bytes = await fs.readFile(output);
      assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'));
    }
  }
});
