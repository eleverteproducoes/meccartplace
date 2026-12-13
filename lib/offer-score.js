import { buyingVerdict } from './buy-verdict.js';
import { ensureOfferHistory, OFFER_SOURCES } from './offer-history.js';
import { MAX_CENTS } from '../assets/finance-model.js';

const DAY=86400000, OFFSET=10800000;
const day=t=>Math.floor((t-OFFSET)/DAY);
const range=(v,max,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const clamp=n=>Math.max(0,Math.min(100,n));
const weights=[30,25,20,15,10];

async function ensureOfferReviews(db) {
  await ensureOfferHistory(db);
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS offer_reviews_v1(observation_id TEXT PRIMARY KEY, evidence TEXT NOT NULL, updated_at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS offer_listing_reviews(product_id TEXT NOT NULL, reference_url TEXT NOT NULL, source TEXT NOT NULL, evidence TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(product_id,reference_url,source))'),
  ]);
}

export function validEvidence(e) {
  return e && range(e.seller,100) && range(e.stars,50,10) && range(e.reviews,100000000,1)
    && range(e.delivery,365) && range(e.freight,MAX_CENTS) && range(e.warranty,120)
    && typeof e.support==='boolean' && typeof e.vendor==='string' && e.vendor.trim().length>0 && e.vendor.length<=100;
}

export function evaluate(rows,e,now) {
  const first=day(now)-29;
  const observations=rows.filter(r=>range(r.amount,MAX_CENTS,1)&&range(r.checked_at,now)&&day(r.checked_at)>=first)
    .sort((a,b)=>b.checked_at-a.checked_at);
  const last=observations[0];
  const prior=observations.filter(r=>day(r.checked_at)<day(last.checked_at));
  const daily=[...new Map(prior.reverse().map(r=>[day(r.checked_at),r.amount])).values()];
  const mean=daily.length?daily.reduce((a,b)=>a+b,0)/daily.length:null;
  const fresh=!!last && now-last.checked_at<=DAY;
  const reasons=[];
  if(!fresh) reasons.push('Registre uma cotação de até 24 horas com o link exato da vitrine.');
  if(daily.length<7) reasons.push('Histórico anterior de '+daily.length+' de 7 dias necessários.');
  const valid=validEvidence(e);
  if(!valid) reasons.push('Confira e salve os dados do vendedor, produto, entrega e garantia.');
  else if(e.reviews<10) reasons.push('São necessárias pelo menos 10 avaliações do produto.');
  const scores=[
    fresh && daily.length>=7 ? clamp(60+200*(1-last.amount/mean)) : null,
    valid ? e.seller : null,
    valid && e.reviews>=10 ? e.stars*2 : null,
    valid && fresh ? (clamp(100-10*Math.max(0,e.delivery-1))+clamp(100-500*e.freight/last.amount))/2 : null,
    valid ? Math.min(60,5*e.warranty)+(e.support?40:0) : null
  ];
  const total=reasons.length?null:Math.round(scores.reduce((sum,s,i)=>sum+s*weights[i]/100,0));
  const blocked=valid && (e.seller<80 || e.stars<30);
  if(blocked) reasons.push('Recomendação bloqueada por reputação abaixo de 80% ou produto abaixo de 3 estrelas.');
  const label=total===null?'Dados insuficientes':blocked?'Não recomendamos':total>=90?'Excelente oportunidade':total>=75?'Compra recomendada':total>=60?'Considere esperar':'Não recomendamos';
  const score={total,label,blocked:!!blocked,reasons,fresh,days:daily.length,mean:mean===null?null:Math.round(mean),
    amount:last?.amount,checked:last?.checked_at,observation:last?.observation_id,
    criteria:scores.map((s,i)=>({weight:weights[i],points:s===null?null:Math.round(s*weights[i])/100}))};
  return {...score,verdict:buyingVerdict(score,e,now)};
}

export async function offerScore(db,product,source,body=null,now=Date.now(),target=null) {
  const fail=(error,status)=>Response.json({error},{status});
  if(!OFFER_SOURCES.includes(source))return fail('Fonte inválida.',400);
  await ensureOfferReviews(db);
  let link=product.link;
  if(target!==null){
    const row=await db.prepare(`SELECT s.reference_url AS url FROM offer_price_history h
      JOIN offer_price_sources s USING(observation_id) WHERE h.product_id=? AND h.affiliate_link=?
      AND s.source=? AND h.observation_id=?`).bind(product.id,product.link,source,target).first();
    if(!safeReference(row?.url))return fail('Anúncio indisponível.',404);
    link=row.url;
  }
  const {results}=await db.prepare(`WITH ranked AS (
    SELECT h.amount,h.checked_at,h.observation_id,
      row_number() OVER (PARTITION BY CAST((h.checked_at-10800000)/86400000 AS INTEGER)
        ORDER BY h.checked_at DESC,h.observation_id DESC) AS pos
    FROM offer_price_history h JOIN offer_price_sources s USING(observation_id)
    WHERE h.product_id=? AND h.affiliate_link=? AND s.reference_url=?
      AND s.source=? AND h.checked_at BETWEEN ? AND ? AND h.amount BETWEEN 1 AND ?
    ) SELECT * FROM ranked WHERE pos=1 ORDER BY checked_at DESC`)
    .bind(product.id,product.link,link,source,(day(now)-29)*DAY+OFFSET,now,MAX_CENTS).all();
  const current=results[0];
  if(target!==null && target!==current?.observation_id)return fail('Cotação substituída. Volte ao comparador.',409);
  const stable=await db.prepare('SELECT evidence,updated_at FROM offer_listing_reviews WHERE product_id=? AND reference_url=? AND source=?').bind(product.id,link,source).first();
  const legacy=stable?null:await db.prepare(`SELECT v.evidence,v.updated_at FROM offer_reviews_v1 v
    JOIN offer_price_history h USING(observation_id) JOIN offer_price_sources s USING(observation_id)
    WHERE h.product_id=? AND h.affiliate_link=? AND s.reference_url=? AND s.source=?
    ORDER BY v.updated_at DESC LIMIT 1`).bind(product.id,product.link,link,source).first();
  let saved=stable||legacy;
  if(body){
    if(!current || current.observation_id!==body.observation || body.link!==link || now-current.checked_at>DAY)
      return fail('Cotação alterada ou vencida. Atualize o Score.',409);
    if(!validEvidence(body.evidence))return fail('Confira os campos da avaliação.',400);
    const {seller,stars,reviews,delivery,freight,warranty,support,vendor}=body.evidence;
    const destination=body.evidence.destination?.trim?.().toLowerCase().replace(/\s+/g,' ')||'';
    if(destination.length>50)return fail('Destino inválido.',400);
    const evidence=JSON.stringify({destination,seller,stars,reviews,delivery,freight,warranty,support,vendor:vendor.trim()});
    if(body.version!==(saved?.updated_at||0))return fail('Avaliação alterada. Atualize o Score.',409);
    const update=await db.prepare(`INSERT INTO offer_listing_reviews(product_id,reference_url,source,evidence,updated_at)
      VALUES(?,?,?,?,?) ON CONFLICT(product_id,reference_url,source) DO UPDATE SET
      evidence=excluded.evidence,updated_at=excluded.updated_at WHERE updated_at=?`)
      .bind(product.id,link,source,evidence,now,body.version).run();
    if(!update.meta.changes)return fail('Avaliação alterada. Atualize o Score.',409);
    saved={evidence,updated_at:now};
  }
  const currentEvidence=saved&&now>=saved.updated_at&&now-saved.updated_at<DAY?JSON.parse(saved.evidence):null;
  return Response.json({...evaluate(results,currentEvidence,now),link,evidence:currentEvidence,version:saved?.updated_at||0});
}

function safeReference(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password;
  } catch { return false; }
}

export async function comparisonData(db,product,now=Date.now()){
  await ensureOfferReviews(db);
  const {results}=await db.prepare(`WITH ranked AS (
    SELECT h.amount,h.checked_at,h.observation_id,s.source,s.reference_url,
      CASE WHEN v.updated_at>=? AND v.updated_at<=? THEN v.evidence END AS evidence,
      row_number() OVER (PARTITION BY s.source,s.reference_url,CAST((h.checked_at-10800000)/86400000 AS INTEGER)
        ORDER BY h.checked_at DESC,h.observation_id DESC) AS pos
    FROM offer_price_history h LEFT JOIN offer_price_sources s USING(observation_id)
    LEFT JOIN offer_listing_reviews v ON v.product_id=h.product_id AND v.reference_url=s.reference_url AND v.source=s.source
    WHERE h.product_id=? AND h.affiliate_link=? AND h.checked_at BETWEEN ? AND ?
      AND h.amount BETWEEN 1 AND ?
  ) SELECT r.*,v.evidence FROM ranked r LEFT JOIN offer_reviews_v1 v USING(observation_id)
    WHERE pos=1 ORDER BY checked_at DESC, r.observation_id DESC`)
    .bind(now-DAY,now,product.id,product.link,(day(now)-29)*DAY+OFFSET,now,MAX_CENTS).all();
  const groups=new Map();
  let unlinked=false;
  for(const r of results){
    if(!safeReference(r.reference_url)||!OFFER_SOURCES.includes(r.source)){unlinked=true;continue;}
    const key=r.source+'|'+r.reference_url;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
  }
  const seen=new Set(),offers=[];
  for(const rows of groups.values()){
    const r=rows[0],url=new URL(r.reference_url);
    url.hash='';
    if(seen.has(url.href))continue;
    seen.add(url.href);
    const e=r.evidence?JSON.parse(r.evidence):null;
    const score=evaluate(rows,e,now);
    offers.push({...score,source:r.source,link:r.reference_url,vendor:e?.vendor,
      destination:e?.destination||'',delivery:e?.delivery,freight:e?.freight,
      cost:validEvidence(e)?r.amount+e.freight:null});
  }
  return Response.json({offers,unlinked,now});
}
