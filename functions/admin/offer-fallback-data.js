import {readSite} from '../../lib/site.js';
import {ensureReferenceAudit} from '../../lib/offer-reference-audit.js';
import {directOfferUrl,fallbackRegistry,FALLBACK_AFTER,PREVIEW_ORIGIN,setFallback} from '../../lib/offer-fallback.js';
import {readLimit} from './affiliate-reconciliation.js';

const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const preview=request=>new URL(request.url).origin===PREVIEW_ORIGIN;
export async function onRequestGet({request,env}){
 if(!preview(request))return json({error:'Somente no Preview.'},404);
 try{
  const db=env.TRAFFIC_DB;
  const [rows,site]=await Promise.all([fallbackRegistry(db),readSite(db)]);
  const visible=site.products.filter(p=>p.visible),links=new Map(visible.map(p=>[p.id,p.link]));
  const sources=rows.filter(r=>links.get(r.productId)===r.affiliateLink).map(({affiliateLink,...r})=>r);
  return json({sources,products:visible.map(({id,name})=>({id,name})),eligibleAfter:FALLBACK_AFTER});
 }catch{return json({error:'Fontes alternativas indisponíveis.'},503);}
}
export async function onRequestPost({request,env}){
 if(!preview(request))return json({error:'Somente no Preview.'},404);
 if(request.headers.get('Origin')!==PREVIEW_ORIGIN||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'Origem ou formato inválido.'},403);
 const data=await readLimit(request,2048);
 if(!data||(data.action!==undefined&&data.action!=='disable'))return json({error:'Dados inválidos.'},400);
 const enabled=data.action!=='disable',source=directOfferUrl(data.url);
 if(!source||(enabled&&data.authorized!==true))return json({error:'Informe um link direto autorizado de produto (Mercado Livre ou Magalu), sem parâmetros.'},400);
 try{
  const db=env.TRAFFIC_DB,{products}=await readSite(db);
  const product=products.find(p=>p.visible&&p.id===data.productId);
  if(!product||product.link===source.url)return json({error:'Escolha um produto visível e uma referência diferente do link da vitrine.'},400);
  if(!enabled)await ensureReferenceAudit(db);
  if(!await setFallback(db,product,source,enabled))return json({error:'Limite de referências atingido ou referência não encontrada.'},409);
  return onRequestGet({request,env});
 }catch{return json({error:'Falha ao salvar a referência.'},503);}
}
