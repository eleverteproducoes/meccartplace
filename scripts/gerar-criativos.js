#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { get as httpsGet } from 'node:https';
import * as fs from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { PREVIEW, signedStorageUrl } from './wan-campaign-sync.mjs';

export const formats=Object.freeze({feed:[1080,1350],story:[1080,1920]});
const maxPhoto=4_000_000, maxRender=6_000_000, hour=3_600_000;
const refRx=/^[a-f0-9]{64}$/;
const idRx=/^[A-Za-z0-9_-]{1,110}$/;
const mediaKeys=Object.keys(formats);
const bucket='campaign-preview';
const template=new URL('../templates/criativo-oferta.html',import.meta.url);
const notice='Publicidade: podemos receber comissão pelo link de afiliado.';
const timeFormatter=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const hash=value=>createHash('sha256').update(value).digest('hex');
const clean=(value,max)=>typeof value==='string'?value.normalize('NFC').replace(/[\p{Cc}\p{Cf}]+/gu,' ').trim().replace(/\s+/gu,' ').slice(0,max):'';
function rule(value,error){if(!value)throw new Error(error);}

function safeHttps(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&url.hostname.includes('.')&&!isIP(url.hostname)?url:null;
  }catch{return null;}
}
export function normalizeOffer(raw,{now=Date.now(),verified=false}={}) {
  const title=clean(raw?.title,104);
  if(!idRx.test(raw?.productId??'')||!refRx.test(raw?.offerRef??'')||!title||
     !safeHttps(raw?.affiliateUrl)||!safeHttps(raw?.listingUrl)) return null;
  const price=raw.price;
  if(price?.source!=='official'||price.currency!=='BRL'||!Number.isSafeInteger(price.amount)||
     price.amount<1||price.amount>999_999_999||!Number.isSafeInteger(price.checkedAt)||
     price.checkedAt>now||now-price.checkedAt>=hour)return null;
  const trust=clean(raw.trust?.label,52);
  return {productId:raw.productId,offerRef:raw.offerRef,title,affiliateUrl:raw.affiliateUrl,listingUrl:raw.listingUrl,
    price:{amount:price.amount,checkedAt:price.checkedAt,currency:'BRL',source:'official'},trust,
    lowest30Days:verified&&raw.lowest30Days===true,
    imageUrl:typeof raw.imageUrl==='string'?raw.imageUrl.slice(0,850):''};
}
export function imageMime(buffer) {
  if(buffer.length>=24&&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&
      buffer.readUInt32BE(8)===13&&buffer.toString('ascii',12,16)==='IHDR'){
    const w=buffer.readUInt32BE(16),h=buffer.readUInt32BE(20);
    return w&&h&&w*h<=25_000_000?'image/png':'';
  }
  if(buffer.length>=4&&buffer[0]===255&&buffer[1]===216&&buffer[2]===255) return 'image/jpeg';
  if(buffer.length>=16&&buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')return 'image/webp';
  return '';
}
export function isPublicIPv4(value) {
  if(isIP(value)!==4)return false;
  const [a,b,c]=value.split('.').map(Number);
  return a>0&&a<224&&![10,127].includes(a)&&
    !(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&
    !(a===192&&[0,168].includes(b))&&!(a===198&&(b===18||b===19||b===51&&c===100))&&
    !(a===203&&b===0&&c===113);
}
function fetchPhoto(url,address) {
  return new Promise((resolve,reject)=>{
    const req=httpsGet(url,{headers:{Accept:'image/jpeg,image/png,image/webp'},family:4,autoSelectFamily:false,
      lookup:(_host,options,cb)=>options?.all?cb(null,[{address,family:4}]):cb(null,address,4)
    },response=>{
      if(response.statusCode!==200||Number(response.headers['content-length'])>maxPhoto){
        response.destroy();reject(new Error('Imagem indisponível.'));return;
      }
      const type=response.headers['content-type']?.split(';')[0].trim();
      if(!['image/jpeg','image/png','image/webp'].includes(type)){response.destroy();reject(new Error('Formato de imagem inválido.'));return;}
      let size=0;const chunks=[];
      response.on('data',chunk=>{
        size+=chunk.length;if(size>maxPhoto){req.destroy(new Error('Imagem acima do limite.'));return;}
        chunks.push(chunk);
      });
      response.on('error',reject);
      response.on('end',()=>{const body=Buffer.concat(chunks);resolve(imageMime(body)===type?body:null);});
    });
    const timer=setTimeout(()=>req.destroy(new Error('Imagem não respondeu.')),5000);
    req.on('error',reject);req.on('close',()=>clearTimeout(timer));
  });
}
async function localPhoto(directory, productId) {
  if(!directory)return null;
  const root=await fs.realpath(directory);
  for(const ext of ['.png','.jpg','.jpeg','.webp']){
    const file=await fs.realpath(path.join(root,productId+ext)).catch(()=>null);
    if(!file)continue;
    const relative=path.relative(root,file);
    if(path.isAbsolute(relative)||relative==='..'||relative.startsWith('..'+path.sep))continue;
    const info=await fs.stat(file);
    if(info.isFile()&&info.size>0&&info.size<=maxPhoto){
      const content=await fs.readFile(file);
      if(content.length<=maxPhoto&&imageMime(content))return content;
    }
  }
  return null;
}
export async function resolvePhoto(offer,{imageDir,imageHosts=[],trustedRemote=false}={}) {
  try {
    const local=await localPhoto(imageDir,offer.productId);
    if(local)return local;
  }catch{}
  try {
    const url=safeHttps(offer.imageUrl);
    if(!trustedRemote||!url||!imageHosts.includes(url.hostname))return null;
    let timer;
    let rows;
    try {
      rows=await Promise.race([lookup(url.hostname,{family:4,all:true}),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new Error('A imagem não respondeu.')),3000);
      })]);
    } finally {clearTimeout(timer);}
    if(!rows.length||rows.some(item=>!isPublicIPv4(item.address)))return null;
    return await fetchPhoto(url,rows[0].address);
  }catch{return null;}
}
export function pngDimensions(b){
  return imageMime(b)==='image/png'?[b.readUInt32BE(16),b.readUInt32BE(20)]:null;
}
function toDataUri(photo) {
  const type=photo&&imageMime(photo);
  return type?'data:'+type+';base64,'+photo.toString('base64'):'';
}
export function displayOffer(offer,kind) {
  return {kind,title:offer.title,price:brl.format(offer.price.amount/100),badge:offer.lowest30Days,
    meta:'Conferido em '+timeFormatter.format(offer.price.checkedAt)+' · preço pode mudar',
    cta:kind==='story'?'Confira pelo link':'Veja a oferta no anúncio'};
}
export async function renderVariant(browser, html, data, photo, size) {
  const [w,h]=size;
  const context=await browser.newContext({viewport:{width:w/2,height:h/2},deviceScaleFactor:2,serviceWorkers:'block',offline:true});
  try{
    await context.route('**/*',route=>route.abort());
    const page=await context.newPage();
    await page.setContent(html,{waitUntil:'domcontentloaded',timeout:8000});
    const shown=await page.evaluate(async ({data,src})=>{
      const art=document.querySelector('.art');art.dataset.format=data.kind;
      const title=document.getElementById('title');title.textContent=data.title;
      if(data.title.length>48)title.dataset.dense='';if(data.title.length>81)title.dataset.long='';
      const price=document.getElementById('price');price.textContent=data.price;
      if(data.price.length>11)price.dataset.wide='';
      document.getElementById('meta').textContent=data.meta;
      document.getElementById('cta').textContent=data.cta;
      document.getElementById('badge').hidden=!data.badge;
      if(!src)return false;
      const img=document.getElementById('product-photo');
      const valid=await new Promise(resolve=>{
        const timer=setTimeout(()=>resolve(false),1800);
        img.onload=()=>{clearTimeout(timer);resolve(img.naturalWidth*img.naturalHeight<=25_000_000);};
        img.onerror=()=>{clearTimeout(timer);resolve(false);};
        img.src=src;
      });
      if(valid){img.alt=data.title;img.hidden=false;document.getElementById('hero').dataset.imagem='';}
      else img.removeAttribute('src');
      return valid;
    },{data,src:toDataUri(photo)});
    const png=await page.screenshot({type:'png',scale:'device',animations:'disabled',timeout:8000});
    const dim=pngDimensions(png);
    rule(dim?.[0]===w&&dim[1]===h&&png.length<=maxRender,'Saída não tem as dimensões esperadas ou excede 6 MB.');
    return {png,shown};
  }finally{await context.close();}
}
async function smallJson(file,limit=1_000_000) {
  const st=await fs.stat(file);
  rule(st.isFile()&&st.size<=limit,'Arquivo de entrada excede o limite.');
  return JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/u,''));
}
async function previewApi(resource,key,{body,fetchImpl=globalThis.fetch}={}){
  rule(typeof key==='string'&&key.trim().length>=24,'Configure WAN_CAMPAIGN_SYNC_KEY de forma privada.');
  let res;
  try {res=await fetchImpl(PREVIEW+'/api/campaign-sync/'+resource,{
    method:body?'POST':'GET',signal:AbortSignal.timeout(30000),redirect:'error',
    headers:{'x-sync-key':key.trim(),Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  });}catch{throw new Error('O Preview não respondeu. Os arquivos locais foram preservados.');}
  if(!res.ok)throw new Error('Preview ('+resource+'): HTTP '+res.status+'. Os arquivos locais foram preservados.');
  try{return await res.json();}catch{throw new Error('Resposta inválida do Preview.');}
}
export async function syncImages(offer,localRef,rendered,{key,supabaseUrl,fetchImpl=globalThis.fetch}={}){
  const bucketOrigin=safeHttps(supabaseUrl);
  rule(bucketOrigin&&/^[a-z0-9]{20}\.supabase\.co$/.test(bucketOrigin.hostname)&&bucketOrigin.pathname==='/'&&!bucketOrigin.search,
    'Informe a URL oficial do projeto de Storage no ambiente privado.');
  const files=Object.fromEntries(mediaKeys.map(kind=>{
    const buf=rendered[kind]?.png;
    const dim=buf&&pngDimensions(buf);
    rule(dim&&dim[0]===formats[kind][0]&&dim[1]===formats[kind][1]&&buf.length<=maxRender,'Par de imagens incompleto ou inválido.');
    return [kind,{sha256:hash(buf),size:buf.length,type:'image/png'}];
  }));
  const body={format:'offer_images',productId:offer.productId,offerRef:offer.offerRef,localRef,
    lowest30Days:offer.lowest30Days===true,files,
    igCaption:notice+' Confira as condições no anúncio. Preço e disponibilidade podem mudar.',
    whatsappCopy:notice+' Confira a oferta diretamente no anúncio:\n'+offer.affiliateUrl};
  const reservation=await previewApi('uploads',key,{body,fetchImpl});
  rule(/^pkg-[a-f0-9]{32}$/.test(reservation?.id??''),'O Preview não confirmou a reserva.');
  if(['pending_review','approved'].includes(reservation.status))return reservation;
  // Validate BOTH grants before sending any file and never forward the Preview key to Storage.
  const grants=mediaKeys.map(kind=>{
    const u=reservation.uploads?.[kind];
    if(u?.uploaded===true)return null;
    const loc=signedStorageUrl(u?.url,bucketOrigin.origin);
    rule(loc&&new URL(loc).pathname==='/storage/v1/object/upload/sign/'+bucket+'/packages/'+reservation.id+'/'+kind+'.png'&&
      [...new URL(loc).searchParams.keys()].join(',')==='token','A autorização não corresponde à imagem desta oferta.');
    return loc;
  });
  for(const [index,kind] of mediaKeys.entries()){
    if(!grants[index])continue;
    let res;
    try {res=await fetchImpl(grants[index],{method:'PUT',redirect:'error',signal:AbortSignal.timeout(45000),
      headers:{'Content-Type':'image/png'},body:rendered[kind].png});
    }catch{throw new Error('A transferência temporária falhou. Reexecute para retomar.');}
    if(!res.ok&&res.status!==409)throw new Error('Storage ('+kind+'): HTTP '+res.status+'. O arquivo local foi preservado.');
  }
  const result=await previewApi('packages',key,{body:{id:reservation.id},fetchImpl});
  rule(result?.id===reservation.id&&['pending_review','approved'].includes(result.status),'O Preview não confirmou as duas imagens.');
  return result;
}

async function launch({browserPath}={}) {
  let mod;
  try {mod=await import('playwright-core');}
  catch{throw new Error('playwright-core não encontrado. Instale a versão documentada no projeto local.');}
  if(browserPath)rule(path.isAbsolute(browserPath),'Informe um caminho absoluto para o Chromium de teste.');
  return mod.chromium.launch(browserPath?{executablePath:browserPath,headless:true}:{channel:'msedge',headless:true});
}
const write=async (file,data)=>{
  const pending=file+'.'+process.pid+'.tmp';
  try{await fs.writeFile(pending,data,{mode:0o600});await fs.rename(pending,file);}
  finally{await fs.rm(pending,{force:true});}
};
async function readEnv(envFile) {
  if(!envFile)return {};
  const st=await fs.stat(envFile);rule(st.isFile()&&st.size<=30000,'Arquivo de ambiente privado inválido.');
  return parseEnv(await fs.readFile(envFile,'utf8'));
}
export async function run(args,{env=process.env,now=Date.now(),launchBrowser=launch,fetchImpl=globalThis.fetch}={}){
  const { values:v }=parseArgs({args,options:{
    input:{type:'string'},'from-preview':{type:'boolean'},sync:{type:'boolean'},'env-file':{type:'string'},
    'image-dir':{type:'string'},'image-host':{type:'string',multiple:true},out:{type:'string'},
    'browser-path':{type:'string'},help:{type:'boolean'}
  }});
  if(v.help)return null;
  rule(Boolean(v.input)!==Boolean(v['from-preview']),'Informe --input arquivo.json ou --from-preview (só um).');
  rule(!v.sync||v['from-preview'],'--sync exige --from-preview. JSON local não habilita envio.');
  const conf={...await readEnv(v['env-file']),...env};
  if(v.sync)rule(!v['browser-path'],'Use o Microsoft Edge local para enviar ao Preview.');
  const key=conf.WAN_CAMPAIGN_SYNC_KEY;
  const snapshot=v.input?await smallJson(v.input):await previewApi('creative-offers',key,{fetchImpl});
  const list=Array.isArray(snapshot)?snapshot:snapshot?.offers;
  rule(Array.isArray(list)&&list.length<=100,'O JSON deve conter uma lista de até 100 ofertas.');
  const data=list.map(item=>normalizeOffer(item,{now,verified:!v.input})).filter(Boolean);
  const result={rendered:0,synced:0,skipped:list.length-data.length,failures:0,items:[]};
  if(!data.length)return result;
  const html=await fs.readFile(template,'utf8'), dir=path.resolve(v.out||'criativos-renderizados');
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  const browser=await launchBrowser({browserPath:v['browser-path']});
  try{
    for(const offer of data){
      try{
        const source=await resolvePhoto(offer,{imageDir:v['image-dir'],imageHosts:v['image-host']??[],trustedRemote:!v.input});
        const localRef='art-'+hash(JSON.stringify([offer,source&&hash(source),'template-v1'])).slice(0,32);
        const files={};
        for(const kind of mediaKeys)files[kind]=await renderVariant(browser,html,displayOffer(offer,kind),source,formats[kind]);
        const target=path.join(dir,offer.productId+'-'+localRef.slice(4,16));
        await fs.mkdir(target,{recursive:true,mode:0o700});
        for(const kind of mediaKeys)await write(path.join(target,offer.productId+'-'+kind+'.png'),files[kind].png);
        const manifest={productId:offer.productId,offerRef:offer.offerRef,format:'offer_images',price:offer.price,lowest30Days:offer.lowest30Days,
          imageFallback:mediaKeys.some(k=>!files[k].shown),files:Object.fromEntries(mediaKeys.map(k=>[k,{name:offer.productId+'-'+k+'.png',sha256:hash(files[k].png),size:files[k].png.length}]))};
        await write(path.join(target,'manifesto.json'),JSON.stringify(manifest,null,2)+'\n');
        result.rendered++;
        const item={id:offer.productId,directory:target,imageFallback:manifest.imageFallback};
        result.items.push(item);
        if(v.sync){
          const sent=await syncImages(offer,localRef,files,{key,supabaseUrl:conf.WAN_SUPABASE_PROJECT_URL||conf.SUPABASE_URL,fetchImpl});
          item.previewPackage=sent.id;result.synced++;
        }
      }catch(error){
        result.failures++;result.items.push({id:offer.productId,error:clean(error.message,240)});
      }
    }
  }finally{await browser.close();}
  return result;
}
const help='Uso: node scripts/gerar-criativos.js --input ofertas.json | --from-preview [--sync] [--env-file arquivo] [--out pasta] [--image-dir pasta] [--image-host host]';
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  run(process.argv.slice(2)).then(result=>{
    if(result===null)console.log(help);
    else{
      if(!result.rendered&&!result.failures)console.log('Nenhuma oferta aprovada com cotação oficial válida. Nada foi enviado.');
      console.log(JSON.stringify(result,null,2));if(result.failures)process.exitCode=1;
    }
  }).catch(error=>{console.error(clean(error.message,240));process.exitCode=1;});
}
