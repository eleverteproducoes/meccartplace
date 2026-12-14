import { campaignId } from '../../assets/marketing-model.js';
import { ensureMarketing } from '../../lib/marketing.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { SHOPEE_PREVIEW, listShopeeLinks, saveShopeeLinkJob, shopeeListingMatchesProduct, shopeeProductUrl, shopeeShortUrl } from '../../lib/shopee-links.js';
import { readLimit } from './affiliate-reconciliation.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>json({error},status);
const preview=request=>new URL(request.url).origin===SHOPEE_PREVIEW;
async function prepare(db){await ensureTeam(db);await ensureMarketing(db);}
export async function onRequestGet({request,env}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 try {await prepare(env.TRAFFIC_DB);return json(await listShopeeLinks(env.TRAFFIC_DB));}
 catch{return fail('A fila de links está indisponível.',503);}
}
export async function onRequestPost({request,env}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 if(request.headers.get('Origin')!==SHOPEE_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return fail('Origem ou formato inválido.',403);
 const input=await readLimit(request,2500);
 const origin=shopeeProductUrl(input?.origin);
 const manual=input?.action==='manual';
 const manualLink=manual?shopeeShortUrl(input?.link):'';
 const manualLabel=manual&&typeof input?.label==='string'&&/^[a-zA-Z0-9]{1,40}$/.test(input.label)?input.label:'';
 if(!origin||!campaignId(input?.campaignId)||!['queue','manual'].includes(input?.action)||input?.confirmed!==true||manual&&(!manualLink||!manualLabel))
  return fail('Confira a campanha, o anúncio direto e a confirmação. Para um link existente, informe também seu Sub ID.',400);
 try{
  const db=env.TRAFFIC_DB;await prepare(db);
  const campaign=await db.prepare('SELECT target FROM marketing_campaigns WHERE id=?').bind(input.campaignId).first();
  if(campaign&&!shopeeListingMatchesProduct(campaign.target,origin))return fail('O anúncio pertence a outro produto. Selecione a campanha correta.',409);
  const valid=await saveShopeeLinkJob(db,{campaignId:input.campaignId,origin,manualLink,manualLabel});
  if(!valid)return fail('Campanha não aprovada, link diferente do já registrado ou etiqueta em uso.',409);
  return json(await listShopeeLinks(db));
 }catch{return fail('Não foi possível salvar o link.',503);}
}
