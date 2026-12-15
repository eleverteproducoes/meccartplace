import { mkdtemp, readFile, rm, writeFile, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pngDimensions, run } from '../scripts/gerar-criativos.js';
const dir=await mkdtemp(path.join(os.tmpdir(),'mec-criativo-'));
try{
 const now=Date.now();
 const fixture={approved:true,productId:'fixture-local',offerRef:'b'.repeat(64),
  title:'Oferta sintética para validar os formatos',price:{currency:'BRL',amount:12345,checkedAt:now-1000,source:'official'},
  affiliateUrl:'https://s.shopee.com.br/fixture',listingUrl:'https://shopee.com.br/product/123/456',lowest30Days:true};
 const input=path.join(dir,'ofertas.json');
 await writeFile(input,JSON.stringify({offers:[fixture]}));
 // Header points to a 1×1 PNG with invalid/missing image data: browser decode must fall back.
 await writeFile(path.join(dir,fixture.productId+'.png'),Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001','hex'));
 const args=['--input',input,'--out',dir,'--image-dir',dir];
 if(process.env.CHROMIUM_PATH)args.push('--browser-path',await realpath(process.env.CHROMIUM_PATH));
 const runResult=await run(args,{now});
 assert.equal(runResult.rendered,1);assert.equal(runResult.failures,0);
 assert.equal(runResult.items[0].imageFallback,true);
 const slot=runResult.items[0].directory;
 const manifest=JSON.parse(await readFile(path.join(slot,'manifesto.json')));
 assert.equal(manifest.lowest30Days,false);
 const feed=await readFile(path.join(slot,manifest.files.feed.name)),story=await readFile(path.join(slot,manifest.files.story.name));
 assert.deepEqual(pngDimensions(feed),[1080,1350]);assert.deepEqual(pngDimensions(story),[1080,1920]);
 // Reuse a real PNG as an explicitly authorized local fixture photo.
 await writeFile(path.join(dir,fixture.productId+'.png'),feed);
 const next=await run(args,{now});
 assert.equal(next.rendered,1);assert.equal(next.items[0].imageFallback,false);
 console.log('Edge/Chromium: Feed 1080×1350, Story 1080×1920, fallback e foto local verificados.');
 if(process.env.MECCART_KEEP_TEST_ASSETS==='1')console.log(slot);
} finally{
 if(process.env.MECCART_KEEP_TEST_ASSETS!=='1')await rm(dir,{recursive:true,force:true});
}
