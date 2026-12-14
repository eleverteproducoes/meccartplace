import { LINK_GUARD_PREVIEW, releaseDestination } from './affiliate-link-guard.js';
import { prepareReviewPublication, publicationFingerprint } from './review-publication.js';
import { latestPublicationReview, reviewCampaignId, samePublicationReview } from './review-publication-choice.js';
import { ensureMarketing } from './marketing.js';
import { today } from '../assets/finance-model.js';

export const FUNNEL_PREVIEW=LINK_GUARD_PREVIEW;
export const funnelProduct='redmi-buds-6-play';
export const demandThreshold=5;
const week=7*86400000,day=86400000;
export const funnelDrafts=Object.freeze({
  discovery:'Na hora de escolher um fone sem fio, o que mais pesa pra você: conforto, facilidade de ajustar o som ou chamadas? Estou montando um guia rápido pra ajudar na escolha.',
  reply:'Se você procura um fone compacto para música e podcasts, vale conferir o Redmi Buds 6 Play. Veja se o anúncio diz exatamente “6 Play” e confira a cor, o preço e o frete para seu CEP. Publicidade: posso receber comissão pelo link de afiliado.',
  shopLater:'Reuni na vitrine o que conferir antes de comprar o Redmi Buds 6 Play. Lá você encontra a versão indicada e o link do anúncio conferido. Publicidade: podemos receber comissão.',
});
async function ensureFunnel(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS organic_funnel_daily (
  product_id TEXT NOT NULL, day TEXT NOT NULL, requests INTEGER NOT NULL CHECK(requests BETWEEN 0 AND 200),
  links INTEGER NOT NULL CHECK(links BETWEEN 0 AND requests), updated_at INTEGER NOT NULL,
  PRIMARY KEY(product_id,day))`).run();
}
async function currentPilot(db,now){
 const exists=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_proposals'").first();
 if(!exists)return {state:'needs-review'};
 const row=await db.prepare(`SELECT * FROM ai_proposals WHERE kind='organic_editorial' AND json_valid(payload_json)
  AND json_extract(payload_json,'$.productId')=? ORDER BY created_at DESC,id DESC LIMIT 1`).bind(funnelProduct).first();
 if(!row||row.status!=='applied'||!samePublicationReview(row,await latestPublicationReview(db,row)))return {state:'needs-review',reviewId:row?.id||''};
 const id=await reviewCampaignId(row);
 const campaign=await db.prepare('SELECT id,status,created,channel,medium FROM marketing_campaigns WHERE id=? AND target=?').bind(id,funnelProduct).first();
 if(!campaign||!['planned','active'].includes(campaign.status)||campaign.channel!=='instagram'||campaign.medium!=='social')
  return {state:'needs-campaign',reviewId:row.id};
 const dest=await releaseDestination(db,{productId:funnelProduct,id,now,includeListing:true});
 if(dest?.partner!=='shopee')return {state:'needs-shopee',campaign:id,reviewId:row.id,created:campaign.created};
 const packet=await prepareReviewPublication(db,row.id,await publicationFingerprint(row),{now});
 if(!packet||packet.url!==dest.url)return {state:'needs-proof',campaign:id,reviewId:row.id,created:campaign.created};
 return {state:'ready',campaign:id,reviewId:row.id,created:campaign.created,affiliate:dest.url,listing:dest.listing};
}
async function partnerEvidence(db,pilot,now){
 if(!pilot.campaign)return null;
 const tables=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('affiliate_campaign_labels','affiliate_commissions')").first();
 if(tables?.n!==2)return null;
 const stat=await db.prepare(`SELECT COUNT(*) AS reports,
  COUNT(CASE WHEN a.status='approved' AND a.amount_cents>0 THEN 1 END) AS approved,
  COUNT(CASE WHEN a.status='pending' THEN 1 END) AS pending,
  COUNT(CASE WHEN a.status='reversed' THEN 1 END) AS reversed,
  COALESCE(SUM(CASE WHEN a.status='approved' THEN a.amount_cents ELSE 0 END),0) AS approvedCents
  FROM affiliate_commissions a JOIN affiliate_campaign_labels l USING(partner,label)
  WHERE l.campaign_id=? AND l.partner='shopee' AND a.reported_on BETWEEN ? AND ?`)
  .bind(pilot.campaign,today(new Date(pilot.created)),today(new Date(now))).first();
 return stat?.reports?stat:null;
}
export async function readOrganicFunnel(db,now=Date.now()){
 await ensureMarketing(db);
 await ensureFunnel(db);
 const date=today(new Date(now)),start=today(new Date(now-week+day));
 const [pilot,tally]=await Promise.all([currentPilot(db,now),db.prepare(`SELECT SUM(requests) AS requests,SUM(links) AS links,
  MAX(CASE WHEN day=? THEN requests END) AS todayRequests,MAX(CASE WHEN day=? THEN links END) AS todayLinks
  FROM organic_funnel_daily WHERE product_id=? AND day BETWEEN ? AND ?`).bind(date,date,funnelProduct,start,date).first()]);
 const requests=tally?.requests??0;
 return {product:'Redmi Buds 6 Play',pilot,threshold:demandThreshold,
  requests,links:tally?.links??0,todayRequests:tally?.todayRequests??0,todayLinks:tally?.todayLinks??0,date,
  nextSite:requests>=demandThreshold,commission:await partnerEvidence(db,pilot,now),drafts:funnelDrafts,
  measurement:'Sem cliques do ambiente de teste. Conversas são registros manuais; comissão depende de relatório atribuído.'};
}
export async function saveOrganicFunnelCounts(db,data,now=Date.now()){
 const {requests,links,date}=data||{};
 if(!Number.isSafeInteger(requests)||requests<0||requests>200||!Number.isSafeInteger(links)||links<0||links>requests||
  date!==today(new Date(now)))return false;
 await ensureFunnel(db);
 await db.prepare(`INSERT INTO organic_funnel_daily(product_id,day,requests,links,updated_at) VALUES (?,?,?,?,?)
 ON CONFLICT(product_id,day) DO UPDATE SET requests=excluded.requests,links=excluded.links,updated_at=excluded.updated_at`)
  .bind(funnelProduct,date,requests,links,now).run();
 return true;
}
