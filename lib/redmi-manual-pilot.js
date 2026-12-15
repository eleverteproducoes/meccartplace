import { releaseDestination } from './affiliate-link-guard.js';
import { latestPublicationReview, reviewPayload, samePublicationReview } from './review-publication-choice.js';

export const PILOT_PRODUCT = 'redmi-buds-6-play';
export const PILOT_LISTING = 'https://shopee.com.br/product/829660812/23194926424';
export const PILOT_VARIANT = 'Redmi Buds 6 Play · Preto';
export const PILOT_TTL = 10 * 60 * 1000;
const IG = '“Redução de ruído” em fone: é na chamada ou na música? Antes de comprar, confira se o anúncio é do Redmi Buds 6 Play. Quer ver o anúncio que eu conferi? Me chama no direct. É link de afiliado e posso receber comissão.';
const WA = 'Antes de escolher um fone, vale conferir a versão: este é o Redmi Buds 6 Play, na cor preta. Se quiser ver os detalhes, confira o anúncio na Shopee. É link de afiliado e posso receber comissão.';
const hash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value))))].map(b => b.toString(16).padStart(2,'0')).join('');
const validId = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export function manualPilotPrice(value) {
 if(typeof value !== 'string' || !/^[1-9]\d{0,3},\d{2}$/.test(value.trim()))return null;
 const [whole,cents]=value.trim().split(',');
 return Number(whole)*100+Number(cents);
}

export async function redmiPilotBinding(db, now) {
 const {results}=await db.prepare(`SELECT c.id,c.version,c.caption,p.id AS proposal_id,p.kind,p.title,
  p.status,p.created_at,p.payload_json
 FROM marketing_campaigns c JOIN shopee_link_jobs j ON j.campaign_id=c.id AND j.product_id=c.target
 JOIN ai_proposals p ON c.id='c-'||substr(p.id,4,24) AND p.kind='organic_editorial' AND p.status='applied'
 WHERE c.target=? AND c.status IN ('planned','active') AND j.origin_url=?
 AND NOT EXISTS(SELECT 1 FROM marketing_campaigns other WHERE other.status='active' AND other.id<>c.id) AND j.state IN ('manual','generated')
 ORDER BY c.created DESC LIMIT 2`).bind(PILOT_PRODUCT,PILOT_LISTING).all();
 if(results.length!==1)return null;
 const c=results[0],proposal={...c,id:c.proposal_id};
 if(reviewPayload(proposal)?.productId!==PILOT_PRODUCT||reviewPayload(proposal)?.caption!==c.caption||
    !samePublicationReview(proposal,await latestPublicationReview(db,proposal)))return null;
 const destination=await releaseDestination(db,{productId:PILOT_PRODUCT,id:c.id,now,includeListing:true});
 if(destination?.partner!=='shopee'||destination.listing!==PILOT_LISTING)return null;
 return {id:c.id,link:destination.url,listing:destination.listing,variant:PILOT_VARIANT,
  token:await hash([c.id,c.version,proposal.id,proposal.created_at,proposal.title,proposal.payload_json,destination.url,PILOT_LISTING,PILOT_VARIANT,IG,WA])};
}
async function receiptFor(db, token) {
 const table=await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='redmi_manual_checks'").first();
 if(!table)return null;
 return db.prepare('SELECT id,amount,checked_at FROM redmi_manual_checks WHERE token=? ORDER BY checked_at DESC,id DESC LIMIT 1').bind(token).first();
}
const fresh=(r,now)=>r&&r.checked_at<=now&&r.checked_at>now-PILOT_TTL;
export async function redmiPilotStatus(db, now=Date.now()) {
 const pilot=await redmiPilotBinding(db,now);
 if(!pilot)return {state:'blocked'};
 const receipt=await receiptFor(db,pilot.token);
 return {state:fresh(receipt,now)?'checked':'needs_check',pilot,
  receipt:fresh(receipt,now)?{id:receipt.id,price:receipt.amount,checkedAt:receipt.checked_at,expiresAt:receipt.checked_at+PILOT_TTL}:null};
}
export async function checkRedmiPilot(db, data, now=Date.now()) {
 const amount=manualPilotPrice(data?.price);
 if(!amount||data.confirmed!==true||data.variant!==PILOT_VARIANT||!validId(data.token))return {status:400};
 const pilot=await redmiPilotBinding(db,now);
 if(!pilot||pilot.token!==data.token)return {status:409};
 await db.prepare(`CREATE TABLE IF NOT EXISTS redmi_manual_checks(
  id TEXT PRIMARY KEY, token TEXT NOT NULL, campaign_id TEXT NOT NULL, variant TEXT NOT NULL,
  listing TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), checked_at INTEGER NOT NULL
 )`).run();
 await db.prepare(`INSERT INTO redmi_manual_checks (id,token,campaign_id,variant,listing,amount,checked_at)
  VALUES (?,?,?,?,?,?,?)`).bind(await hash([pilot.token,now,crypto.randomUUID()]),pilot.token,pilot.id,PILOT_VARIANT,PILOT_LISTING,amount,now).run();
 return {status:200,data:await redmiPilotStatus(db,now)};
}
export async function prepareRedmiPilot(db, data, now=Date.now()) {
 if(data?.approved!==true||data.priceFreeMedia!==true||!validId(data.receipt)||!validId(data.token))return {status:400};
 const status=await redmiPilotStatus(db,now);
 if(status.state!=='checked'||status.pilot.token!==data.token||status.receipt.id!==data.receipt)return {status:409};
 // Private pre-flight only. No activation, official quote, public content or send is registered.
 return {status:200,data:{instagram:IG,whatsapp:WA+'\n'+status.pilot.link,storyLink:status.pilot.link,expiresAt:status.receipt.expiresAt}};
}
