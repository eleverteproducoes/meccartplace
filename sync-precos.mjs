#!/usr/bin/env node
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { pathToFileURL } from 'node:url';
import { collectorUrl,extractCollectorPrice } from './lib/collector-evidence.js';
export const PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const MAX_HTML=4*1024*1024, LIMIT=15;
const headers={Accept:'text/html,application/xhtml+xml','Accept-Language':'pt-BR,pt;q=0.9'};
export function detectExecutor(platform=process.platform,env=process.env){
 if(platform==='android'||env.TERMUX_VERSION||/com\.termux(?:\/|$)/.test(env.PREFIX||''))return 'termux';
 return platform==='win32'?'windows':'other';
}
async function boundedHtml(res){
 const advertised=Number(res.headers.get('Content-Length')||0);
 if(advertised>MAX_HTML){await res.body?.cancel().catch(()=>{});throw Error('too_large');}
 const reader=res.body?.getReader(),decoder=new TextDecoder();let size=0,html='';
 if(!reader)throw Error('price_not_found');
 try{for(;;){
  const {value,done}=await reader.read();if(done)return html+decoder.decode();
  size+=value.byteLength;if(size>MAX_HTML)throw Error('too_large');
  html+=decoder.decode(value,{stream:true});
 }}finally{await reader.cancel().catch(()=>{});}
}
export async function collectProduct(product,{fetcher=fetch,timeout=20000}={}){
 const id=product.id,link=product.link,base=collectorUrl(link);
 const fail=error=>({id,link,error});
 if(!base)return fail('unsupported');
 let current=base;
 const signal=AbortSignal.timeout(timeout);
 try{
  for(let hop=0;hop<6;hop++){
   const response=await fetcher(current.url.href,{headers,redirect:'manual',signal});
   if([301,302,303,307,308].includes(response.status)){
    const target=response.headers.get('Location');await response.body?.cancel().catch(()=>{});
    let next;try{next=target&&collectorUrl(new URL(target,current.url).href);}catch{}
    if(!next||next.partner!==base.partner)return fail('redirect_invalid');
    current=next;continue;
   }
   if(!response.ok){await response.body?.cancel().catch(()=>{});return fail('http_error');}
   if(!/text\/html|application\/xhtml\+xml/i.test(response.headers.get('Content-Type')||'')){await response.body?.cancel().catch(()=>{});return fail('price_not_found');}
   const result=extractCollectorPrice(await boundedHtml(response),product,current.url.href);
   return {id,link,...result};
  }
  return fail('redirect_invalid');
 }catch(e){return fail(e?.message==='too_large'?'too_large':e?.message==='price_not_found'?'price_not_found':'network_error');}
}
export async function runCollector({args=process.argv.slice(2),env=process.env,platform=process.platform,fetcher=fetch,
 ask=async question=>{const rl=readline.createInterface({input,output});try{return await rl.question(question);}finally{rl.close();}},
 log=console.log,err=console.error}={}){
 const argVal=prefix=>(args.find(a=>a.startsWith(prefix))||'').slice(prefix.length);
 const urlArgs=args.filter(a=>a==='--url'||a.startsWith('--url='));
 const base=(urlArgs[0]?argVal('--url='):PREVIEW).replace(/\/+$/,'');
 if(urlArgs.length>1||base!==PREVIEW){err('O coletor de testes aceita somente: '+PREVIEW);return 2;}
 const auto=args.includes('--auto'),executor=detectExecutor(platform,env);
 const supplied=argVal('--key=')||env.MECCART_SYNC_KEY||'';
 const key=(supplied||(!auto?await ask('Digite a SYNC_PRICE_KEY: '):'')).trim();
 if(!key){err('SYNC_PRICE_KEY nao informada.');return 1;}
 const apiHeaders={'x-sync-key':key,'x-price-sync-mode':auto?'automatic':'manual','x-price-sync-protocol':'2'};
 try{
  log('1/3 Buscando produtos no Preview...');
  const response=await fetcher(base+'/api/sync-prices',{headers:apiHeaders,redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok){err('HTTP '+response.status+' ao buscar produtos.');return 1;}
  const {products=[],paused=false,protocol}=await response.json();
  if(paused){log('Verificação automática de preços pausada no painel.');return 0;}
  if(protocol!==2){err('Servidor ainda não suporta coleta robusta. Nenhum preço enviado.');return 1;}
  if(!products.length){log('Nenhum produto visível.');return 0;}
  log('2/3 Coletando preços com verificação de anúncio ('+executor+')...');
  const items=[];
  for(const p of products){
   const result=await collectProduct(p,{fetcher});items.push(result);
   log(result.error?'  -- '+p.name+' · '+result.error:'  OK '+p.name+' · R$ '+(result.amount/100).toFixed(2).replace('.',','));
  }
  const ok=items.filter(i=>!i.error).length;
  if(!auto&&/^n/i.test((await ask('Registrar '+ok+' preço(s) e '+(items.length-ok)+' falha(s) no Preview? (S/n) ')).trim()))return 0;
  log('3/3 Sincronizando observações no Preview...');
  let saved=0,failed=0,recordedFailures=0;
  for(let i=0;i<items.length;i+=LIMIT){
   const post=await fetcher(base+'/api/sync-prices',{method:'POST',redirect:'error',headers:{...apiHeaders,'Content-Type':'application/json'},body:JSON.stringify({protocol:2,executor,items:items.slice(i,i+LIMIT)}),signal:AbortSignal.timeout(20000)});
   const out=await post.json();
   saved+=out.saved||0;failed+=out.failed||0;
   for(const result of out.results||[]){
    if(result.status==='error'){if(result.recorded)recordedFailures++;log('  '+result.id+' · '+result.code+' · '+(result.recorded?'registrada':'não registrada'));}
   }
   if(out.paused){log('Verificação pausada. '+saved+' cotação(ões) recebida(s); lotes restantes não enviados.');return 0;}
   if(!post.ok){err(out.error||'Falha ao sincronizar: HTTP '+post.status);return 1;}
  }
  log('Concluído: '+saved+' cotação(ões) pendente(s) de revisão; '+recordedFailures+'/'+failed+' falha(s) registrada(s).');
  return 0;
 }catch{err('Falha na comunicação com o Preview; não há confirmação do lote.');return 1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.exitCode=await runCollector();
