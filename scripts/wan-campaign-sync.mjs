#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREVIEW = 'https://feature-control-theme.meccartplace.pages.dev';
export const MEDIA = Object.freeze({
  feed: { name: 'feed.jpg', type: 'image/jpeg', max: 1_000_000 },
  reel: { name: 'reel.mp4', type: 'video/mp4', max: 6_000_000 },
  story: { name: 'story.mp4', type: 'video/mp4', max: 6_000_000 },
});
const KINDS = Object.keys(MEDIA);
const HEX = /^[a-f0-9]{64}$/;
const ID = /^[a-zA-Z0-9_-]{1,128}$/;
const REF = /^wan-[a-f0-9]{32}$/;
const NOTICE = 'Publicidade: posso receber comissão pelo link de afiliado.';
const VIDEO_FORMAT = { '.mp4': 'mov', '.mov': 'mov', '.webm': 'matroska' };
const IMAGE_FORMAT = { '.jpg': 'jpeg_pipe', '.jpeg': 'jpeg_pipe', '.png': 'png_pipe' };
const RECIPE = 'wan-pacotes-v1';

function requireRule(pass, msg) {
  if (!pass) throw new Error(msg);
}
function clean(value, cap) {
  return typeof value === 'string' ? value.normalize('NFC').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim().slice(0, cap) : '';
}
function compactTitle(text) {
  const words = clean(text, 82).split(/\s+/u);
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > 24 && line) {
      lines.push(line);
      line = '';
    }
    line = (line + ' ' + word.slice(0, 24)).trim();
  }
  if (line) lines.push(line);
  return lines.slice(0, 3).join('\n');
}
function digest(text) {
  return createHash('sha256').update(text).digest('hex');
}
async function fileHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function jsonFile(file) {
  const stat = await fs.stat(file);
  requireRule(stat.isFile() && stat.size <= 65_536, 'O manifesto local deve ser um JSON de até 64 KB.');
  return JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
}
async function exists(file) {
  try { return (await fs.stat(file)).isFile(); } catch (err) { if (err.code !== 'ENOENT') throw err; return false; }
}
async function source(value, base, formats) {
  requireRule(typeof value === 'string' && value.length <= 4096 && !value.includes('\0'), 'Informe um arquivo de mídia local.');
  const file = path.resolve(base, value);
  const format = formats[path.extname(file).toLowerCase()];
  requireRule(format, 'Formato de entrada não permitido.');
  const stat = await fs.stat(file);
  requireRule(stat.isFile() && stat.size > 0 && stat.size <= 250_000_000, 'Arquivo de mídia local indisponível ou acima de 250 MB.');
  return { file, format, sha256: await fileHash(file) };
}
function inputArgs(src, loop) {
  return [...(loop ? ['-stream_loop', '-1'] : []), '-protocol_whitelist', 'file,pipe',
    '-f', src.format, '-i', src.file];
}
function runFFmpeg(bin, cwd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args],
      { cwd, stdio: 'ignore', windowsHide: true });
    const timer = setTimeout(() => { child.kill(); reject(new Error('O FFmpeg passou do tempo de render.')); }, 180_000);
    timer.unref();
    child.once('error', () => {
      clearTimeout(timer);
      reject(new Error('FFmpeg indisponível. Informe FFMPEG_PATH ou instale uma versão com libx264 e drawtext.'));
    });
    child.once('exit', code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error('FFmpeg não conseguiu montar a mídia. Confira a entrada e o suporte a libx264 e drawtext.'));
    });
  });
}
async function addFont(dir, configured, sourceDir) {
  const candidates = configured ? [path.resolve(sourceDir, configured)] :
    (process.platform === 'win32' ? [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'arial.ttf')] :
      ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf']);
  for (const file of candidates) {
    if (await exists(file)) {
      await fs.copyFile(file, path.join(dir, 'font.ttf'));
      return;
    }
  }
  throw new Error('Fonte TTF não encontrada. Informe WAN_FONT_PATH.');
}
function overlay(line, size, y, color) {
  return 'drawtext=fontfile=font.ttf:textfile=' + line + ':expansion=none:fontcolor=' + color +
    ':fontsize=' + size + ':x=54:y=' + y + ':line_spacing=8';
}
function filter(kind) {
  const story = kind === 'story';
  return [
    'scale=720:1280:force_original_aspect_ratio=increase', 'crop=720:1280', 'setsar=1',
    'drawbox=x=0:y=0:w=iw:h=ih:color=black@0.30:t=fill',
    'drawbox=x=32:y=100:w=656:h=1040:color=0x171218@0.54:t=fill',
    'drawbox=x=54:y=168:w=96:h=5:color=0xefc784:t=fill',
    overlay('brand.txt', 30, 198, '0xefc784'),
    overlay('title.txt', 42, story ? 410 : 462, 'white'),
    overlay(story ? 'story.txt' : 'cta.txt', 29, 930, '0xffe4b6'),
    overlay('notice.txt', 21, 987, 'white'),
  ].join(',');
}
async function render(bin, dir, kind, src) {
  const media = MEDIA[kind];
  if (kind === 'feed') {
    for (const quality of ['4', '8', '13', '20']) {
      await runFFmpeg(bin, dir, [...inputArgs(src, false), '-map', '0:v:0', '-vf', filter(kind), '-frames:v', '1',
        '-an', '-threads', '2', '-q:v', quality, '-map_metadata', '-1', media.name]);
      if ((await fs.stat(path.join(dir, media.name))).size <= media.max) return;
    }
  } else {
    for (const quality of ['26', '29', '32', '36']) {
      await runFFmpeg(bin, dir, [...inputArgs(src, true), '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', filter(kind),
        '-t', kind === 'reel' ? '9' : '6', '-r', '24', '-c:v', 'libx264', '-crf', quality, '-preset', 'veryfast',
        '-threads', '2', '-pix_fmt', 'yuv420p', '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', media.name]);
      if ((await fs.stat(path.join(dir, media.name))).size <= media.max) return;
    }
  }
  throw new Error('A mídia ficou acima do limite após a recompressão: ' + kind + '.');
}
export async function filesOf(dir) {
  const files = {};
  for (const kind of KINDS) {
    const { name, type, max } = MEDIA[kind];
    const file = path.join(dir, name);
    const stat = await fs.lstat(file);
    requireRule(stat.isFile() && stat.size > 0 && stat.size <= max, 'Pacote incompleto ou acima do limite: ' + kind + '.');
    files[kind] = { size: stat.size, sha256: await fileHash(file), type };
  }
  return files;
}
export async function latestWanOutput(dir) {
  requireRule(typeof dir === 'string' && dir.length, 'Informe manifest.wanVideo ou WAN_OUTPUT_DIR.');
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const known = entries.filter(e => e.isFile() && /^redmi-fundo-wan[\w-]*\.mp4$/i.test(e.name));
  const latest = (await Promise.all(known.map(async e => {
    const p = path.join(dir, e.name);
    return { file: p, time: (await fs.stat(p)).mtimeMs };
  }))).sort((a, b) => b.time - a.time || b.file.localeCompare(a.file))[0];
  requireRule(latest, 'Nenhum redmi-fundo-wan*.mp4 foi localizado em WAN_OUTPUT_DIR.');
  return latest.file;
}
function offerLink(value) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const u = new URL(value);
    return !/\s/.test(value) && u.protocol === 'https:' && !u.username && !u.password && !u.port ? value : '';
  } catch { return ''; }
}
function packageCopies(title, affiliateUrl) {
  return {
    igCaption: title + '. Confira os detalhes antes de escolher. ' + NOTICE,
    whatsappCopy: title + '. Confira a oferta e as condições na loja. ' + NOTICE +
      (affiliateUrl ? '\n' + affiliateUrl : ''),
  };
}
export async function buildCampaign(manifestPath, offer, config = {}) {
  const manifest = await jsonFile(manifestPath);
  const parent = path.dirname(path.resolve(manifestPath));
  const productId = clean(manifest.productId, 128);
  requireRule(ID.test(productId), 'Informe productId no manifesto.');
  const title = clean(offer ? offer.title : manifest.title, 120);
  requireRule(title, 'O título é obrigatório para preparar as mídias.');
  const offerRef = clean(offer ? offer.offerRef : manifest.offerRef, 300);
  const affiliateUrl = offerLink(offer?.affiliateUrl);
  if (offer) requireRule(offerRef && affiliateUrl, 'O Preview não forneceu anúncio elegível e link verificado.');
  const choose = manifest.wanVideo || await latestWanOutput(config.wanOutputDir);
  const wan = await source(choose, parent, VIDEO_FORMAT);
  if (manifest.feedImage) {
    requireRule(manifest.feedImageAuthorized === true, 'Confirme a autorização do titular para usar a foto de capa.');
  }
  const cover = manifest.feedImage ? await source(manifest.feedImage, parent, IMAGE_FORMAT) : wan;
  const copies = packageCopies(title, affiliateUrl);
  const identity = { recipe: RECIPE, productId, offerRef, title, affiliateUrl, ...copies };
  const localRef = 'wan-' + digest(JSON.stringify([identity, wan.sha256, cover.sha256])).slice(0, 32);
  const data = { ...identity, localRef };
  const archive = path.resolve(parent, config.outputDir || 'pacotes-wan');
  await fs.mkdir(archive, { recursive: true });
  const dest = path.join(archive, localRef);
  if (await exists(path.join(dest, 'package.json'))) return { dir: dest, ...data, files: await filesOf(dest) };
  const temp = await fs.mkdtemp(path.join(archive, '.render-'));
  try {
    await addFont(temp, config.font, parent);
    const labels = { brand: 'MECCARTPLACE', title: compactTitle(title), story: 'CONFIRA NA LOJA',
      cta: 'CONHEÇA OS DETALHES', notice: 'Publicidade • Link de afiliado' };
    for (const [key, value] of Object.entries(labels)) await fs.writeFile(path.join(temp, key + '.txt'), value, 'utf8');
    const bin = config.ffmpeg && /[\\/]/.test(config.ffmpeg) ? path.resolve(config.ffmpeg) : (config.ffmpeg || 'ffmpeg');
    for (const kind of KINDS) await render(bin, temp, kind, kind === 'feed' ? cover : wan);
    const files = await filesOf(temp);
    for (const key of [...Object.keys(labels).map(k => k + '.txt'), 'font.ttf']) await fs.unlink(path.join(temp, key));
    await fs.writeFile(path.join(temp, 'package.json'), JSON.stringify({ ...data, files }, null, 2) + '\n', 'utf8');
    await fs.rename(temp, dest);
    return { dir: dest, ...data, files };
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

export async function resumeCampaign(dir) {
  const root = path.resolve(dir);
  const meta = await jsonFile(path.join(root, 'package.json'));
  requireRule(meta.recipe === RECIPE && REF.test(meta.localRef) && path.basename(root) === meta.localRef &&
    ID.test(meta.productId) && typeof meta.offerRef === 'string' && meta.offerRef &&
    typeof meta.igCaption === 'string' && typeof meta.whatsappCopy === 'string' &&
    offerLink(meta.affiliateUrl), 'Use a pasta de um pacote gerado com oferta verificada; pacotes offline não podem ser retomados.');
  const files = await filesOf(root);
  requireRule(KINDS.every(k => meta.files?.[k]?.sha256 === files[k].sha256),
    'A mídia do pacote local mudou. Não é seguro retomar esse upload.');
  return { ...meta, dir: root, files };
}

export function previewBase(value = PREVIEW) {
  requireRule(typeof value === 'string' && value.replace(/\/+$/, '') === PREVIEW,
    'Sincronização autorizada somente no Preview MECCARTPLACE.');
  return PREVIEW;
}
export function signedStorageUrl(value, expectedOrigin) {
  try {
    const u = new URL(value);
    const expected = expectedOrigin ? new URL(expectedOrigin) : null;
    const project = /^[a-z0-9]{8,48}\.supabase\.co$/;
    if (!project.test(u.hostname) || u.protocol !== 'https:' || u.username || u.password || u.port || u.hash ||
      (expected && expected.origin !== u.origin) || !u.searchParams.get('token') || u.searchParams.getAll('token').length !== 1 ||
      !/^\/storage\/v1\/object\/upload\/sign\/[a-z0-9_-]+\/[a-zA-Z0-9_./-]+$/.test(u.pathname)) return '';
    return u.href;
  } catch { return ''; }
}
function debugSafeError(stage, status) {
  return new Error(stage + ': HTTP ' + status + '. Os arquivos locais foram mantidos.');
}
async function callPreview(fetchImpl, base, key, api, body) {
  let r;
  try {
    r = await fetchImpl(base + '/api/campaign-sync/' + api, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-sync-key': key, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(45_000), redirect: 'error',
    });
  } catch {
    throw new Error('O Preview ficou indisponível. Os arquivos locais foram mantidos.');
  }
  if (!r.ok) throw debugSafeError('Preview (' + api + ')', r.status);
  try { return await r.json(); } catch { throw new Error('Resposta inválida do Preview.'); }
}
export async function eligibleOffer(manifest, { key, url = PREVIEW, fetchImpl = fetch }) {
  const base = previewBase(url);
  requireRule(typeof key === 'string' && key.trim().length > 0, 'Configure WAN_CAMPAIGN_SYNC_KEY no ambiente privado do Windows.');
  const { offers } = await callPreview(fetchImpl, base, key, 'offers');
  requireRule(Array.isArray(offers), 'O Preview não forneceu a lista de ofertas.');
  return offers.find(v => v && v.productId === manifest.productId && (!manifest.offerRef || v.offerRef === manifest.offerRef)) || null;
}
export async function syncCampaign(data, { key, url = PREVIEW, supabaseUrl, fetchImpl = fetch }) {
  const base = previewBase(url);
  requireRule(typeof key === 'string' && key.trim().length > 0, 'Configure WAN_CAMPAIGN_SYNC_KEY.');
  requireRule(ID.test(data.productId) && REF.test(data.localRef) && data.offerRef && offerLink(data.affiliateUrl),
    'Sincronização bloqueada sem oferta e link verificados pelo Preview.');
  const files = await filesOf(data.dir);
  for (const kind of KINDS) requireRule(files[kind].sha256 === data.files[kind]?.sha256,
    'A mídia local mudou depois de ser gerada; reconstrua o pacote.');
  const { productId, offerRef, localRef, igCaption, whatsappCopy } = data;
  const reservation = await callPreview(fetchImpl, base, key, 'uploads',
    { productId, offerRef, localRef, igCaption, whatsappCopy, files });
  requireRule(typeof reservation.id === 'string' && ID.test(reservation.id), 'Identificador de reserva inválido.');
  if (reservation.status === 'pending_review' || reservation.status === 'approved') {
    return { id: reservation.id, status: reservation.status };
  }
  for (const kind of KINDS) {
    const entry = reservation.uploads?.[kind];
    if (entry?.uploaded === true) continue;
    const signed = signedStorageUrl(entry?.url, supabaseUrl);
    requireRule(signed, 'O Preview não retornou autorização válida de upload para ' + kind + '.');
    const blob = await fs.readFile(path.join(data.dir, MEDIA[kind].name));
    requireRule(blob.length === files[kind].size && HEX.test(files[kind].sha256) && digest(blob) === files[kind].sha256,
      'A mídia local mudou durante a preparação.');
    let response;
    try {
      response = await fetchImpl(signed, { method: 'PUT', headers: { 'Content-Type': files[kind].type },
        body: blob, redirect: 'error', signal: AbortSignal.timeout(90_000) });
    } catch {
      throw new Error('A transferência temporária não respondeu. Reexecute com o mesmo manifesto para retomar.');
    }
    if (!response.ok && response.status !== 409) throw debugSafeError('Transferência (' + kind + ')', response.status);
  }
  const result = await callPreview(fetchImpl, base, key, 'packages', { id: reservation.id });
  requireRule(result?.id === reservation.id && ['pending_review', 'approved'].includes(result.status),
    'O Preview ainda não confirmou o pacote completo.');
  return result;
}

function arg(args, name) {
  return (args.find(x => x.startsWith(name + '=')) || '').slice(name.length + 1);
}
async function main(args) {
  if (args.includes('--help')) {
    console.log('node scripts/wan-campaign-sync.mjs --manifest=C:\\caminho\\pacote.json [--env=C:\\privado\\wan.env] [--sync]');
    console.log('node scripts/wan-campaign-sync.mjs --resume=C:\\caminho\\pacotes-wan\\wan-id --sync --env=C:\\privado\\wan.env');
    return;
  }
  const envFile = arg(args, '--env');
  if (envFile) process.loadEnvFile(envFile);
  const manifest = arg(args, '--manifest');
  const resume = arg(args, '--resume');
  requireRule(Boolean(manifest) !== Boolean(resume), 'Informe --manifest=<arquivo.json> ou --resume=<pasta>. Use --help.');
  const config = { wanOutputDir: process.env.WAN_OUTPUT_DIR, outputDir: arg(args, '--out') || undefined,
    ffmpeg: process.env.FFMPEG_PATH, font: process.env.WAN_FONT_PATH, url: process.env.MECCARTPLACE_PREVIEW_URL || PREVIEW,
    key: process.env.WAN_CAMPAIGN_SYNC_KEY, supabaseUrl: process.env.WAN_SUPABASE_PROJECT_URL };
  if (resume) {
    requireRule(args.includes('--sync'), 'Para retomar, inclua --sync.');
    const result = await syncCampaign(await resumeCampaign(resume), config);
    console.log('Pacote confirmado no Preview: ' + result.id + '. Nenhuma publicação foi feita.');
    return;
  }
  let offer;
  if (args.includes('--sync')) {
    previewBase(config.url);
    if (config.key) {
      try {
        offer = await eligibleOffer(await jsonFile(manifest), config);
      } catch (err) {
        console.warn(err.message);
      }
    }
  }
  const data = await buildCampaign(manifest, offer, config);
  console.log('Pacote local pronto: ' + data.dir);
  if (!args.includes('--sync')) return;
  if (!offer) {
    console.warn('Sem oferta validada ou chave disponível. Nenhuma mídia saiu deste PC.');
    process.exitCode = 2;
    return;
  }
  const result = await syncCampaign(data, config);
  console.log('Pacote confirmado no Preview: ' + result.id + '. Nenhuma publicação foi feita.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(err => {
    console.error('Wan campanhas: ' + (err instanceof Error ? err.message : 'Falha local.'));
    process.exitCode = 1;
  });
}
