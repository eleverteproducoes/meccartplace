import { campaignId } from '../../assets/marketing-model.js';
import { ensureMarketing } from '../../lib/marketing.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { SHOPEE_PREVIEW, listShopeeLinks, moveMisboundShopeeLink, recoverableShopeeLink, saveShopeeLinkJob, shopeeListingMatchesProduct, shopeeProductUrl, shopeeShortUrl } from '../../lib/shopee-links.js';
import { readLimit } from './affiliate-reconciliation.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>json({error},status);
const preview=request=>new URL(request.url).origin===SHOPEE_PREVIEW;
async function prepare(db){await ensureTeam(db);await ensureMarketing(db);}
export async function onRequestGet({request,env}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 try {
  const db=env.TRAFFIC_DB;await prepare(db);
  const campaign=new URL(request.url).searchParams.get('campanha');
  return json({...await listShopeeLinks(db),recoverable:await recoverableShopeeLink(db,campaign)});
 }
 catch{return fail('A fila de links está indisponível.',503);}
}
export async function onRequestPost({request,env}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 if(request.headers.get('Origin')!==SHOPEE_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return fail('Origem ou formato inválido.',403);
 const input=await readLimit(request,2500);
 if(input?.action==='move'){
  if(!campaignId(input.campaignId)||!campaignId(input.from)||input.confirmed!==true)
   return fail('Confirme o anúncio e as duas campanhas antes de corrigir o vínculo.',400);
  try{
   const db=env.TRAFFIC_DB;await prepare(db);
   if(!await moveMisboundShopeeLink(db,{campaignId:input.campaignId,from:input.from}))
    return fail('O vínculo mudou ou já tem histórico de divulgação ou comissão. Atualize a lista antes de continuar.',409);
   return json(await listShopeeLinks(db));
  }catch{return fail('Não foi possível corrigir o vínculo.',503);}
 }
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
  if(!valid){
   const listed=await listShopeeLinks(db);
   if(!listed.campaigns.some(c=>c.id===input.campaignId))
    return fail('A campanha não está planejada com uma decisão editorial aprovada.',409);
   if(manualLabel){
    const label=listed.jobs.find(j=>j.label===manualLabel&&j.campaignId!==input.campaignId);
    if(label){
     const repair=await recoverableShopeeLink(db,input.campaignId);
     return fail(repair?.from===label.campaignId?
      'O Sub ID está preso a um vínculo errado de uma campanha encerrada. Use Corrigir vínculo do link existente.':
      'Este Sub ID já pertence a outra campanha. Gere um novo link no portal com um Sub ID novo; não troque apenas a etiqueta no painel.',409);
    }
   }
   return fail('Já existe outro anúncio ou link nesta campanha. Confira o registro atual antes de salvar.',409);
  }
  return json(await listShopeeLinks(db));
 }catch{return fail('Não foi possível salvar o link.',503);}
}
