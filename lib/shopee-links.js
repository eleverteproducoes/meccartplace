import { latestPublicationReview, reviewPayload, samePublicationReview } from './review-publication-choice.js';
export const SHOPEE_PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const endpoint='https://open-api.affiliate.shopee.com.br/graphql';
export function shopeeProductUrl(input){
 if(typeof input!=='string'||input.length>500||/[\s\\]/u.test(input))return '';
 const url=URL.parse(input);
 if(!url||url.protocol!=='https:'||url.username||url.password||url.port||!['shopee.com.br','www.shopee.com.br'].includes(url.hostname))return '';
 const ids=url.pathname.match(/^\/product\/([1-9]\d{0,19})\/([1-9]\d{0,19})\/?$/)||url.pathname.match(/^\/[^/]+-i\.([1-9]\d{0,19})\.([1-9]\d{0,19})\/?$/);
 return ids?'https://shopee.com.br/product/'+ids[1]+'/'+ids[2]:'';
}
// Known direct listings, verified against their exact catalog products.
// Reject only a proven contradiction; a new unknown listing still needs human attestation.
const knownListings=new Map([
 ['https://shopee.com.br/product/829660812/23194926424','redmi-buds-6-play'],
 ['https://shopee.com.br/product/381108935/22693489648','lattafa-asad'],
]);
export function shopeeListingMatchesProduct(productId,listing){
 const ref=shopeeProductUrl(listing);
 return Boolean(ref&&(!knownListings.has(ref)||knownListings.get(ref)===productId));
}
export function shopeeShortUrl(input){
 return typeof input==='string'&&/^https:\/\/(?:s\.shopee\.com\.br|shope\.ee)\/[a-zA-Z0-9]{4,40}$/.test(input)?input:'';
}
export function hasShopeeCredentials(env){
 return typeof env.SHOPEE_AFFILIATE_APP_ID==='string'&&/^\d{1,32}$/.test(env.SHOPEE_AFFILIATE_APP_ID)&&
  typeof env.SHOPEE_AFFILIATE_SECRET==='string'&&env.SHOPEE_AFFILIATE_SECRET.trim().length>=8;
}
export async function generateShopeeLink(env,origin,label,{fetchImpl=fetch,now=Date.now()}={}){
 if(!hasShopeeCredentials(env)||shopeeProductUrl(origin)!==origin||!/^[A-Za-z0-9]{1,40}$/.test(label))return '';
 const timestamp=Math.floor(now/1000), id=env.SHOPEE_AFFILIATE_APP_ID;
 const query='mutation { generateShortLink(input:{originUrl:'+JSON.stringify(origin)+',subIds:['+JSON.stringify(label)+']}) { shortLink } }';
 const body=JSON.stringify({query});
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id+timestamp+body+env.SHOPEE_AFFILIATE_SECRET));
 const signature=[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
 try {
  const response=await fetchImpl(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),headers:{
   'Content-Type':'application/json',Authorization:'SHA256 Credential='+id+', Timestamp='+timestamp+', Signature='+signature},body});
  if(!response.ok)return '';
  const json=await response.json();
  return json.errors?.length?'':shopeeShortUrl(json.data?.generateShortLink?.shortLink);
 }catch{return '';}
}

export async function ensureShopeeLinks(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS shopee_link_jobs (
 campaign_id TEXT PRIMARY KEY, product_id TEXT NOT NULL, origin_url TEXT NOT NULL,
 label TEXT NOT NULL UNIQUE, short_url TEXT NOT NULL DEFAULT '',
 state TEXT NOT NULL CHECK(state IN ('queued','processing','generated','manual','needs_review')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
 )`).run();
}
// Compare against the original approved proposal, not just the presence of an editable draft.
const reviewed=`c.status='planned' AND EXISTS(SELECT 1 FROM ai_proposals p
 WHERE p.kind='organic_editorial' AND p.status='applied' AND c.id='c-'||substr(p.id,4,24)
 AND json_extract(p.payload_json,'$.productId')=c.target)`;
export async function listShopeeLinks(db){
 await ensureShopeeLinks(db);
 const [campaigns,jobs]=await db.batch([
  db.prepare('SELECT c.id,c.name,c.target FROM marketing_campaigns c WHERE '+reviewed+' ORDER BY c.created DESC LIMIT 200'),
  db.prepare(`SELECT j.campaign_id AS campaignId,j.product_id AS productId,j.origin_url AS origin,j.label,j.short_url AS link,
    j.state,COALESCE(c.name,j.product_id) AS name,c.status AS campaignStatus
    FROM shopee_link_jobs j LEFT JOIN marketing_campaigns c ON c.id=j.campaign_id ORDER BY j.created_at DESC LIMIT 200`),
 ]);
 const movedExists=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shopee_link_reassignments'").first();
 const moved=movedExists?(await db.prepare(`SELECT r.from_campaign AS sourceId,r.to_campaign AS campaignId,r.origin_url AS origin,
   r.label,r.moved_at AS movedAt,c.name,d.name AS toName FROM shopee_link_reassignments r
   LEFT JOIN marketing_campaigns c ON c.id=r.from_campaign LEFT JOIN marketing_campaigns d ON d.id=r.to_campaign
   ORDER BY r.moved_at DESC LIMIT 20`).all()).results:[];
 return {campaigns:campaigns.results||[],jobs:(jobs.results||[]).map(j=>({...j,
  blocked:!shopeeListingMatchesProduct(j.productId,j.origin),
 })),moved};
}
export async function saveShopeeLinkJob(db,{campaignId,origin,manualLink='',manualLabel=''},now=Date.now()){
 await ensureShopeeLinks(db);
 const target=await db.prepare('SELECT target FROM marketing_campaigns WHERE id=?').bind(campaignId).first();
 if(!target||!shopeeListingMatchesProduct(target.target,origin))return false;
 const label=manualLink?manualLabel:'mc'+campaignId.replace(/-/g,'');
 const result=await db.prepare(`INSERT OR IGNORE INTO shopee_link_jobs
  (campaign_id,product_id,origin_url,label,short_url,state,created_at,updated_at)
  SELECT c.id,c.target,?,?,?,?,?,? FROM marketing_campaigns c WHERE c.id=? AND ${reviewed}
  ON CONFLICT(campaign_id) DO UPDATE SET label=excluded.label, short_url=excluded.short_url,
   updated_at=excluded.updated_at,state='manual'
  WHERE excluded.state='manual' AND shopee_link_jobs.state IN ('queued','needs_review')
  AND shopee_link_jobs.origin_url=excluded.origin_url`)
 .bind(origin,label,manualLink,manualLink?'manual':'queued',now,now,campaignId).run();
 if(result.meta.changes)return true;
 const row=await db.prepare('SELECT origin_url,label,short_url FROM shopee_link_jobs WHERE campaign_id=?').bind(campaignId).first();
 return row?.origin_url===origin&&(!manualLink||(row.label===label&&row.short_url===manualLink));
}
const campaignKey=id=>typeof id==='string'&&/^c-[a-f0-9]{24}$/.test(id);
async function retainedHistoryGuards(db){
 const {results}=await db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name IN
  ('marketing_metrics','affiliate_campaign_labels','affiliate_release_links','publication_review_receipts','campaign_pace_launches')`).all();
 const have=new Set((results||[]).map(r=>r.name));
 if(!have.has('affiliate_release_links'))return null;
 return [
  have.has('marketing_metrics')?"NOT EXISTS(SELECT 1 FROM marketing_metrics m WHERE m.campaign=j.campaign_id AND m.total>0)":'',
  have.has('affiliate_campaign_labels')?"NOT EXISTS(SELECT 1 FROM affiliate_campaign_labels l WHERE l.partner='shopee' AND (l.label=j.label OR l.campaign_id=j.campaign_id))":'',
  have.has('publication_review_receipts')?"NOT EXISTS(SELECT 1 FROM publication_review_receipts r WHERE r.campaign_id=j.campaign_id)":'',
  have.has('campaign_pace_launches')?"NOT EXISTS(SELECT 1 FROM campaign_pace_launches a WHERE a.campaign_id=j.campaign_id)":'',
 ].filter(Boolean).map(q=>' AND '+q).join('');
}
async function eligibleRecovery(db,recipient,source='',now=Date.now()){
 if(!campaignKey(recipient)||source&&!campaignKey(source)||recipient===source)return null;
 await ensureShopeeLinks(db);
 const guards=await retainedHistoryGuards(db);
 if(guards===null)return null;
 const target=await db.prepare(`SELECT c.* FROM marketing_campaigns c WHERE c.id=? AND c.channel='instagram' AND c.medium='social' AND ${reviewed}
  AND NOT EXISTS(SELECT 1 FROM shopee_link_jobs j WHERE j.campaign_id=c.id)
  AND NOT EXISTS(SELECT 1 FROM affiliate_release_links p WHERE p.scope='shopee' AND p.key=c.id)`).bind(recipient).first();
 if(!target)return null;
 const row=await db.prepare("SELECT * FROM ai_proposals WHERE id LIKE ? AND kind='organic_editorial' AND status='applied' AND json_valid(payload_json) AND json_extract(payload_json,'$.productId')=?")
  .bind('og-'+recipient.slice(2)+'%',target.target).all();
 if(row.results?.length!==1 || reviewPayload(row.results[0])?.caption!==target.caption ||
   !samePublicationReview(row.results[0],await latestPublicationReview(db,row.results[0])))return null;
 const listings=[...knownListings.entries()].filter(([,productId])=>productId===target.target).map(([listing])=>listing);
 if(!listings.length)return null;
 const {results}=await db.prepare(`SELECT j.*,c.name FROM shopee_link_jobs j
  JOIN marketing_campaigns c ON c.id=j.campaign_id AND c.status='finished' AND c.target=j.product_id
  JOIN affiliate_release_links p ON p.scope='shopee' AND p.key=j.campaign_id AND p.product_id=j.product_id
   AND p.listing=j.origin_url AND p.link=j.short_url
  WHERE j.product_id<>? AND j.state='manual' AND j.origin_url IN (SELECT value FROM json_each(?))
  AND (?='' OR j.campaign_id=?) AND p.verified_at BETWEEN ? AND ? ${guards} LIMIT 2`)
  .bind(target.target,JSON.stringify(listings),source,source,now-30*86400000,now).all();
 if(results?.length!==1)return null;
 const job=results[0];
 if(!shopeeShortUrl(job.short_url)||!shopeeListingMatchesProduct(target.target,job.origin_url)||
   shopeeListingMatchesProduct(job.product_id,job.origin_url))return null;
 return {target,job,guards,proposal:row.results[0]};
}
export async function recoverableShopeeLink(db,campaignId,now=Date.now()){
 const pair=await eligibleRecovery(db,campaignId,'',now);
 return pair?{from:pair.job.campaign_id,to:pair.target.id,label:pair.job.label,origin:pair.job.origin_url,
  fromName:pair.job.name,toName:pair.target.name}:null;
}

export async function moveMisboundShopeeLink(db,{campaignId,from,now=Date.now()}){
 if(!campaignKey(from))return false;
 const pair=await eligibleRecovery(db,campaignId,from,now);
 if(!pair)return false;
 const {target,job,guards,proposal}=pair;
 await db.prepare(`CREATE TABLE IF NOT EXISTS shopee_link_reassignments (
   from_campaign TEXT NOT NULL,to_campaign TEXT NOT NULL,from_product TEXT NOT NULL,to_product TEXT NOT NULL,
   origin_url TEXT NOT NULL,label TEXT NOT NULL, previous_updated_at INTEGER NOT NULL,moved_at INTEGER NOT NULL,
   PRIMARY KEY(from_campaign,to_campaign))`).run();
 const [moved]=await db.batch([
  db.prepare(`UPDATE shopee_link_jobs AS j SET campaign_id=?,product_id=?,updated_at=? WHERE campaign_id=?
   AND product_id=? AND origin_url=? AND short_url=? AND label=? AND state='manual' AND updated_at=?
   AND EXISTS(SELECT 1 FROM marketing_campaigns c WHERE c.id=j.campaign_id AND c.status='finished' AND c.target=j.product_id)
   AND EXISTS(SELECT 1 FROM marketing_campaigns c WHERE c.id=? AND c.version=? AND c.target=? AND c.caption=? AND ${reviewed})
   AND EXISTS(SELECT 1 FROM ai_proposals p WHERE p.id=? AND p.status='applied' AND p.created_at=? AND p.payload_json=?)
   AND NOT EXISTS(SELECT 1 FROM shopee_link_jobs same WHERE same.campaign_id=?)
   AND NOT EXISTS(SELECT 1 FROM affiliate_release_links p WHERE p.scope='shopee' AND p.key=?) ${guards}`)
   .bind(target.id,target.target,now,job.campaign_id,job.product_id,job.origin_url,job.short_url,job.label,job.updated_at,
    target.id,target.version,target.target,target.caption,proposal.id,proposal.created_at,proposal.payload_json,target.id,target.id),
  db.prepare(`INSERT INTO shopee_link_reassignments(from_campaign,to_campaign,from_product,to_product,origin_url,label,previous_updated_at,moved_at)
   SELECT ?,?,?,?,?,?,?,? WHERE changes()=1`).bind(job.campaign_id,target.id,job.product_id,target.target,job.origin_url,job.label,job.updated_at,now)
 ]);
 return Boolean(moved.meta.changes);
}

export async function tickShopeeLinks(env,{now=Date.now(),fetchImpl=fetch}={}){
 if(env.SHOPEE_LINKS_PREVIEW!=='1'||env.MELI_OAUTH_ORIGIN!==SHOPEE_PREVIEW||!hasShopeeCredentials(env))return 'disabled';
 const db=env.TRAFFIC_DB;
 await ensureShopeeLinks(db);
 // Do not reissue a request after an unknown result or interrupted execution.
 await db.prepare("UPDATE shopee_link_jobs SET state='needs_review',updated_at=? WHERE state='processing' AND updated_at<?").bind(now,now-120000).run();
 const job=await db.prepare(`UPDATE shopee_link_jobs SET state='processing',updated_at=?
 WHERE state='queued' AND campaign_id=(SELECT j.campaign_id FROM shopee_link_jobs j
 JOIN marketing_campaigns c ON c.id=j.campaign_id AND c.target=j.product_id
 WHERE j.state='queued' AND ${reviewed} ORDER BY j.created_at,j.campaign_id LIMIT 1)
 RETURNING campaign_id,product_id,origin_url,label`).bind(now).first();
 if(!job)return 'idle';
 const url=(!job.product_id||shopeeListingMatchesProduct(job.product_id,job.origin_url))?
  await generateShopeeLink(env,job.origin_url,job.label,{now,fetchImpl}):'';
 const state=url?'generated':'needs_review';
 await db.prepare("UPDATE shopee_link_jobs SET state=?,short_url=?,updated_at=? WHERE campaign_id=? AND state='processing' AND updated_at=?")
 .bind(state,url,now,job.campaign_id,now).run();
 return state;
}
