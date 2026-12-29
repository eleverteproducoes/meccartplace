import {captureMutationCount,changedCountSQL} from './transaction-invariants.js';
import {hasHumanProposalReceipt,humanReceiptGuard} from './publication-human.js';
import {humanDecisionActorFor} from '../functions/admin/_middleware.js';
import {decisionSnapshotWhere,decisionSnapshotArgs} from './review-dedupe.js';
import { ensureCampaignPace } from './campaign-pace.js';
import { ensureBrandSelection, selectionHolds } from './brand-selection.js';
import { latestPublicationReview, samePublicationReview } from './review-publication-choice.js';
import { isMayaAngle, mayaArt, mayaArtStillValid, mayaLearned } from './maya-learning.js';
import { readSite } from './site.js';
import { ensureMarketing } from './marketing.js';
import { today } from '../assets/finance-model.js';

export const ORGANIC_PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const PILOT_ID='lattafa-asad', MAX_BRIEFS=100;
const commercial=/(?:r\s*\$|\$|€|%|\b(?:pre[cç]os?|estoque|descontos?|liquida[cç][aã]o|frete|cupom|pix|promo[cç][aã]o|parcelas?|parcelado|oferta|gr[aá]tis|gratu[ií]to|menor valor|mais barat[oa]|[uú]ltimas unidades)\b|(?:https?:|www\.)|\b\d+[,.]\d{2}\b)/iu;
const clean=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim().normalize('NFC'):'';
const safeText=(v,max,min=0)=>{const s=clean(v,max);return s.length>=min&&!commercial.test(s)&&!/[<>\x00-\x1f]/.test(s)?s:''};
export const affiliateNotice='Publicidade | Podemos receber comissão pelo link de afiliado.';
export const pilotEditorial=Object.freeze({
 productId:PILOT_ID,sources:[{title:'Lattafa · ficha oficial do Asad',url:'https://lattafa.com/product/asad/'},
 {title:'Lattafa · variantes da linha Asad',url:'https://lattafa.com/product/asad-collection-25-ml/'}],
 variant:'EDP 100 ml original, não Zanzibar, Bourbon, Elixir ou kit.',
 facts:'A Lattafa descreve pimenta-preta na saída, café no coração e baunilha e madeiras na base.',
 fits:'Quem prefere fragrâncias quentes e especiadas e busca uma opção para a noite.',
 caution:'Se você prefere fragrâncias frescas e leves, vale experimentar na pele antes.',
 verifiedOn:'2026-12-14',origin:'manufacturer'
});
export const redmiEditorial=Object.freeze({
 productId:'redmi-buds-6-play',
 sources:[
  {title:'Xiaomi Brasil · Redmi Buds 6 Play',url:'https://www.mi.com/br/product/redmi-buds-6-play/'},
  {title:'Xiaomi Brasil · Especificações',url:'https://www.mi.com/br/product/redmi-buds-6-play/specs/'},
 ],
 variant:'Redmi Buds 6 Play, não Redmi Buds 6, Lite, Active ou Pro.',
 facts:'Segundo a Xiaomi, cada fone pesa 3,6 g. O modelo tem driver dinâmico (10 mm) e permite ajustar a equalização no app Xiaomi Earbuds.',
 fits:'Quem procura fones compactos para ouvir música ou podcasts no dia a dia.',
 caution:'Antes de comprar, confira se o anúncio informa exatamente Redmi Buds 6 Play e confirme a cor selecionada.',
 verifiedOn:'2026-12-14',origin:'manufacturer',
});
export function evidenceUrl(v){
 if(typeof v!=='string'||v.length>400||/[\s\\]/u.test(v))return '';
 const u=URL.parse(v);
 if(!u||u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')
  ||/^[\d.]+$/.test(u.hostname)||u.hostname.endsWith('.local')||u.hostname.endsWith('.internal'))return '';
 u.hash=''; u.search=''; return u.href;
}
function normalizeBrief(data){
 const variant=safeText(data.variant,130,5),facts=safeText(data.facts,350,12),fits=safeText(data.fits,220,10),caution=safeText(data.caution,220,10);
 if(!variant||!facts||!fits||!caution||!Array.isArray(data.sources)||!data.sources.length||data.sources.length>3)return null;
 const sources=data.sources.map(s=>({title:safeText(s?.title,90,3),url:evidenceUrl(s?.url)}));
 if(sources.some(s=>!s.title||!s.url)||new Set(sources.map(s=>s.url)).size!==sources.length)return null;
 return {variant,facts,fits,caution,sources};
}
export function buildOrganicEditorial(product,brief,{angle='',art={kind:'text'}}={}){
 const url=URL.parse(product?.link||'');
 const allowedHosts=['meli.la','mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br',
  'magazinevoce.com.br','www.magazinevoce.com.br','divulgador.magalu.com','www.divulgador.magalu.com',
  'shope.ee','s.shopee.com.br','shopee.com.br','www.shopee.com.br'];
 if(!product?.visible||!url||url.protocol!=='https:'||url.username||url.password||url.port||
  !allowedHosts.includes(url.hostname)||url.pathname==='/')return null;
 const editorial=normalizeBrief(brief),name=safeText(product.name,110,3);
 if(!editorial||!name)return null;
 const intro=name+' ('+editorial.variant.replace(/[.!?]+$/u,'')+').';
 const blocks=angle==='rotina'?['Como '+name+' se encaixa no seu dia?',editorial.fits,intro,editorial.facts,editorial.caution]:
   angle==='escolha'?['Pensando em escolher '+name+'? Compare primeiro a versão.',editorial.caution,intro,editorial.facts,'Para quem faz sentido: '+editorial.fits]:
   [intro,editorial.facts,'Para quem faz sentido: '+editorial.fits,editorial.caution];
 const caption=[affiliateNotice,...blocks,'Confira a versão indicada na vitrine.'].join('\n\n');
 return {productId:product.id,link:product.link,caption,...editorial,verifiedOn:brief.verifiedOn,
  origin:brief.origin,commissionStatus:'unconfirmed',...(isMayaAngle(angle)?{maya:{angle,art,headline:name}}:{})};
}

export async function ensureOrganicBriefs(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS organic_editorial_briefs (
 product_id TEXT PRIMARY KEY, evidence_json TEXT NOT NULL, updated_at INTEGER NOT NULL
 )`).run();
}
export async function saveOrganicBrief(db,site,data){
 const product=site.products.find(p=>p.id===data.productId&&p.visible);
 const evidence=normalizeBrief(data);
 if(!product||!evidence||data.attested!==true||!['manufacturer','independent'].includes(data.sourceType))return false;
 const now=Date.now();
 const brief={...evidence,productId:product.id,origin:data.sourceType,verifiedOn:today(new Date(now))};
 if(!buildOrganicEditorial(product,brief))return false;
 await ensureOrganicBriefs(db);
 const result=await db.prepare(`INSERT INTO organic_editorial_briefs(product_id,evidence_json,updated_at)
 SELECT ?,?,? WHERE (SELECT COUNT(*) FROM organic_editorial_briefs) < ? OR EXISTS
 (SELECT 1 FROM organic_editorial_briefs WHERE product_id=?)
 ON CONFLICT(product_id) DO UPDATE SET evidence_json=excluded.evidence_json,updated_at=excluded.updated_at
 WHERE organic_editorial_briefs.evidence_json<>excluded.evidence_json`)
 .bind(product.id,JSON.stringify(brief),now,MAX_BRIEFS,product.id).run();
 if(result.meta.changes)return true;
 return (await db.prepare('SELECT evidence_json FROM organic_editorial_briefs WHERE product_id=?').bind(product.id).first())?.evidence_json===JSON.stringify(brief);
}
export async function editorialBriefs(db,{maya=false}={}){
 await ensureOrganicBriefs(db);
 const {results}=await db.prepare('SELECT product_id,evidence_json FROM organic_editorial_briefs ORDER BY updated_at DESC LIMIT 100').all();
 const map=new Map([[PILOT_ID,pilotEditorial],...(maya?[[redmiEditorial.productId,redmiEditorial]]:[])]);
 for(const row of results||[]){try{map.set(row.product_id,JSON.parse(row.evidence_json));}catch{}}
 return map;
}
const sha=async content=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content)))].map(n=>n.toString(16).padStart(2,'0')).join('');
async function candidate(product,brief,options){
 const draft=brief&&buildOrganicEditorial(product,brief,options);
 if(!draft)return null;
 const payload=JSON.stringify(draft);
 // Reconfirming the same evidence should not recreate a decided or pending item.
 const {verifiedOn:_date,...identity}=draft;
 const id='og-'+(await sha(JSON.stringify(identity))).slice(0,32);
 return {id,payload};
}
export async function organicState(db,site){
 const map=await editorialBriefs(db);
 const cards=await Promise.all(site.products.filter(p=>p.visible).slice(0,100).map(async p=>{
  const brief=map.get(p.id),next=await candidate(p,brief);
  return {p,brief,next};
 }));
 const {results}=await db.prepare("SELECT id,status FROM ai_proposals WHERE kind='organic_editorial' AND id IN (SELECT value FROM json_each(?))")
  .bind(JSON.stringify(cards.flatMap(c=>c.next?[c.next.id]:[]))).all();
 const saved=new Map((results||[]).map(row=>[row.id,row]));
 return cards.map(({p,brief,next})=>{
  if(!next)return {id:p.id,name:p.name,status:'needs_evidence'};
  const row=saved.get(next.id);
  return {id:p.id,name:p.name,brief,status:row?.status||'ready',proposalId:row?.id||''};
 });
}
export async function queueOrganicEditorial(db,site,{productId='',now=Date.now(),angle='',maya=false}={}){
 const map=await editorialBriefs(db,{maya});
 for(const [id,brief] of map){
  if(productId&&id!==productId)continue;
  const p=site.products.find(product=>product.id===id);
  const selected=maya&&p?.visible?(isMayaAngle(angle)?angle:
   id===redmiEditorial.productId?((await mayaLearned(db,id,now)).preferred||'rotina'):''):'';
  const next=await candidate(p,brief,selected?{angle:selected,art:await mayaArt(db,p)}:undefined);
  if(!next)continue;
  const result=await db.prepare(`INSERT OR IGNORE INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail)
   SELECT ?,?,'copywriter','organic_editorial',?,?,'awaiting_review','Curadoria e legenda sem alegação comercial. Comissão não confirmada.'
   WHERE ?=0 OR NOT EXISTS(SELECT 1 FROM ai_proposals WHERE kind='organic_editorial' AND status='awaiting_review'
    AND json_valid(payload_json) AND json_extract(payload_json,'$.productId')=?)`)
  .bind(next.id,now,'Editorial orgânico · '+p.name,next.payload,selected?1:0,id).run();
  if(result.meta.changes)return {id:next.id,created:true};
  if(productId&&!selected)return {id:next.id,created:false};
  if(productId){
   const saved=await db.prepare('SELECT id,status FROM ai_proposals WHERE id=?').bind(next.id).first();
   const open=selected?await db.prepare(`SELECT id FROM ai_proposals WHERE kind='organic_editorial' AND status='awaiting_review'
    AND json_valid(payload_json) AND json_extract(payload_json,'$.productId')=? ORDER BY created_at DESC LIMIT 1`).bind(id).first():null;
   return {id:open?.id||saved?.id||next.id,created:false,pending:Boolean(open),status:saved?.status};
  }
 }
 return null;
}
export const EDITORIAL_WAITING='Legenda aprovada. Aguardando vaga na fila de campanhas. Nada foi publicado.';
const EDITORIAL_PLANNED='Campanha planejada após revisão. Nenhuma publicação foi enviada.';
const queuedCap=error=>String(error?.message||'').includes('MC_PACE_PLANNED');
async function ensureEditorialWaitlist(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS editorial_campaign_waitlist(
  proposal_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, approved_at INTEGER NOT NULL)`).run();
}
export async function editorialRevisionMatches(db,proposal,site){
 const payload=JSON.parse(proposal.payload_json);
 const product=site.products.find(p=>p.visible&&p.id===payload.productId);
 const angle=payload.maya?.angle;
 const next=await candidate(product,(await editorialBriefs(db,{maya:isMayaAngle(angle)})).get(payload.productId),
  isMayaAngle(angle)?{angle,art:payload.maya.art}:undefined);
 if(payload.maya&&!await mayaArtStillValid(db,product,payload.maya.art))
  throw Error('A proposta contém uma foto cuja autorização ou versão mudou. Gere uma nova versão.');
 if(!next||next.id!==proposal.id||product.link!==payload.link)
  throw Error('A proposta contém evidência ou link desatualizado. Gere uma nova versão.');
 return payload;
}
export async function approveOrganicEditorial(db,proposal,site=undefined,extendBatch=null,{defer=false,feedbackBatch=null,exact=null,context=null}={}){
 if(typeof extendBatch!=='function'||typeof feedbackBatch!=='function'||!exact||context?.request?.method!=='POST'||new URL(context.request.url).pathname!=='/admin/review-data'||!humanDecisionActorFor(context.data,context.request,db))return false;
 site??=await readSite(db);
 const payload=await editorialRevisionMatches(db,proposal,site);
 await ensureMarketing(db);
 const stamp=Date.now(),campaignId='c-'+proposal.id.slice(3,27);
 const exactWhere=exact?decisionSnapshotWhere('ai_proposals'):'';
 const exactArgs=exact?decisionSnapshotArgs(exact):[];
 const primaryId=crypto.randomUUID(),primary=changedCountSQL(primaryId);
 try{
  const [result]=await db.batch(await extendBatch([
  db.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
   SELECT ?,?,'instagram','social','planned',?,?,?,?,?
   WHERE EXISTS(SELECT 1 FROM ai_proposals WHERE id=? AND kind='organic_editorial' AND status='awaiting_review'
    AND title=? AND payload_json=?${exactWhere}) AND (SELECT COUNT(*) FROM marketing_campaigns)<200
   ON CONFLICT(id) DO NOTHING`)
   .bind(campaignId,proposal.title.slice(0,100),today(new Date(stamp)),payload.caption,payload.productId,stamp,stamp,
    proposal.id,proposal.title,proposal.payload_json,...exactArgs),
  captureMutationCount(db,primaryId),
  db.prepare(`UPDATE ai_proposals SET status='applied',detail='Campanha planejada após revisão. Nenhuma publicação foi enviada.'
   WHERE id=? AND kind='organic_editorial' AND status='awaiting_review' AND title=? AND payload_json=? AND ${primary.sql}=1`)
   .bind(proposal.id,proposal.title,proposal.payload_json,...primary.args)
  ],{primaryMutationId:primaryId}));
  return Boolean(result.meta.changes);
 }catch(error){
  if(!defer||!queuedCap(error))throw error;
  await ensureEditorialWaitlist(db);
  const waitlist=db.prepare(`INSERT INTO editorial_campaign_waitlist(proposal_id,created_at,approved_at)
    SELECT ?,?,? WHERE changes()=1 ON CONFLICT(proposal_id) DO UPDATE SET created_at=excluded.created_at,
    approved_at=excluded.approved_at`).bind(proposal.id,proposal.created_at,stamp);
  const [saved]=await db.batch(await feedbackBatch([
   db.prepare(`UPDATE ai_proposals SET status='applied',detail=? WHERE id=? AND kind='organic_editorial'
    AND status='awaiting_review' AND created_at=? AND payload_json=? AND title=?${exactWhere}`)
    .bind(EDITORIAL_WAITING,proposal.id,proposal.created_at,proposal.payload_json,proposal.title,...exactArgs)
  ],{after:[waitlist],afterGuard:{sql:'EXISTS(SELECT 1 FROM editorial_campaign_waitlist WHERE proposal_id=? AND created_at=? AND approved_at=?)',args:[proposal.id,proposal.created_at,stamp]}}));
  return Boolean(saved.meta.changes);
 }
}

export async function flushEditorialWaitlist(db,now=Date.now(),{proposalId=''}={}){
 await ensureEditorialWaitlist(db);
 await ensureCampaignPace(db);
 const count=await db.prepare("SELECT COUNT(*) AS n FROM marketing_campaigns WHERE status='planned'").first();
 const pace=await db.prepare('SELECT level FROM campaign_pace WHERE id=1').first();
 if(count.n>=[3,6,9][pace.level])return false;
 const {results}=await db.prepare(`SELECT p.* FROM editorial_campaign_waitlist q JOIN ai_proposals p
   ON p.id=q.proposal_id AND p.created_at=q.created_at WHERE p.status='applied' AND p.kind='organic_editorial' AND p.detail=?
   AND (?='' OR p.id=?) ORDER BY q.approved_at,q.proposal_id LIMIT 12`).bind(EDITORIAL_WAITING,proposalId,proposalId).all();
 if(!results?.length)return false;
 const site=await readSite(db);
 await ensureBrandSelection(db);
 const holds=await selectionHolds(db,site.products);
 for(const row of results){
  if(!await hasHumanProposalReceipt(db,row))continue;
  const receipt=await humanReceiptGuard('proposal',row);
  let p;
  try{p=await editorialRevisionMatches(db,row,site);}catch{continue;}
  if(holds.has(p.productId)||!samePublicationReview(row,await latestPublicationReview(db,row)))continue;
  const id='c-'+row.id.slice(3,27);
  try{
   const [write]=await db.batch([
    db.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
     SELECT ?,?,'instagram','social','planned',?,?,?,?,? WHERE EXISTS(SELECT 1 FROM ai_proposals WHERE id=?
     AND status='applied' AND detail=? AND created_at=? AND payload_json=? AND title=? AND votes_json=? AND author_id=?${receipt.sql})
     AND (SELECT COUNT(*) FROM marketing_campaigns)<200 ON CONFLICT(id) DO NOTHING`)
     .bind(id,row.title.slice(0,100),today(new Date(now)),p.caption,p.productId,now,now,row.id,EDITORIAL_WAITING,
       row.created_at,row.payload_json,row.title,row.votes_json,row.author_id,...receipt.args),
    db.prepare('UPDATE ai_proposals SET detail=? WHERE id=? AND created_at=? AND detail=? AND changes()=1')
     .bind(EDITORIAL_PLANNED,row.id,row.created_at,EDITORIAL_WAITING)
   ]);
   if(write.meta.changes)return true;
  }catch(error){if(queuedCap(error))return false;throw error;}
 }
 return false;
}

export function validEditorialBarcode(code){
 return typeof code==='string'&&/^\d{13}$/.test(code)&&[...code].reduce((s,d,i)=>s+Number(d)*(i%2===0?1:3),0)%10===0;
}
export async function publicBeautyCandidate(code,{fetchImpl=fetch}={}){
 if(!validEditorialBarcode(code))return {status:'invalid'};
 const root='https://world.openbeautyfacts.org', url=root+'/api/v2/product/'+code+'.json?fields=code,product_name,brands,quantity';
 try{
  const res=await fetchImpl(url,{headers:{Accept:'application/json','User-Agent':'MECCARTPLACE Preview Editorial/1.0 (https://meccartplace.pages.dev)'},redirect:'error',signal:AbortSignal.timeout(4500)});
  if(res.status===404)return {status:'missing'};
  if(!res.ok)return {status:'unavailable'};
  const data=await res.json(), product=data?.product||{};
  if(data.status!==1||String(product.code)!==code)return {status:'missing'};
  const name=clean(product.product_name,160);
  return !name?{status:'missing'}:{status:'candidate',code,name,brand:clean(product.brands,120),
    quantity:clean(product.quantity,70),url:root+'/product/'+code};
 }catch{return {status:'unavailable'};}
}
