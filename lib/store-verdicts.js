import {manualCommercialGuard} from './manual-price-identity.js';
import {evaluate} from './offer-score.js';
import {exactPriceReceiptSql} from './price-publication-receipts.js';
import {pending,buyingVerdict} from './buy-verdict.js';

const DAY=86400000;
export async function storeVerdicts(db,products,official,now,{receiptRequired=false}={}) {
  // One daily closing price per listing and source. Only the latest exact quote can qualify.
  const start=Math.floor((now-10800000)/DAY)*DAY+10800000-29*DAY;
  const {results}=await db.prepare(`WITH daily AS (
    SELECT h.product_id,h.affiliate_link,h.checked_at,h.amount,h.observation_id,s.source,
      row_number() OVER (PARTITION BY h.product_id,h.affiliate_link,s.source,
      CAST((h.checked_at-10800000)/86400000 AS INTEGER)
      ORDER BY h.checked_at DESC,h.observation_id DESC) pos
    FROM offer_price_history h JOIN offer_price_sources s USING(observation_id)
    WHERE h.checked_at BETWEEN ? AND ? AND h.affiliate_link=s.reference_url
      AND s.source IN ('manual','mercadolivre') AND h.amount BETWEEN 1 AND 100000000
      ${receiptRequired?'AND '+exactPriceReceiptSql+' AND '+await manualCommercialGuard(db):''}
  ) SELECT d.*,v.evidence FROM daily d LEFT JOIN offer_reviews_v1 v USING(observation_id)
    WHERE d.pos=1 ORDER BY d.checked_at DESC,d.observation_id DESC`).bind(start,now).all();
  const checks=await db.prepare(`SELECT product_id,reference_url,max(checked_at) t FROM offer_reference_checks
    WHERE result IN ('gone','unavailable','changed') AND streak>=2 AND checked_at BETWEEN ? AND ?
    GROUP BY product_id,reference_url`).bind(now-DAY,now).all();
  const entries=[];
  for(const {id,link,visible} of products){
    if(!visible)continue;
    const rows=results.filter(r=>r.product_id===id && r.affiliate_link===link);
    const last=rows[0];
    if(!last)continue;
    const live=official[id];
    let verdict;
    if(checks.results.some(c=>c.product_id===id && c.reference_url===link && c.t>=last.checked_at))
      verdict=pending('A disponibilidade do anúncio precisa ser confirmada.');
    else if(live?.link===link && Math.round(live.price*100)!==last.amount)
      verdict=pending('O preço mudou desde a avaliação. Aguardamos nova conferência.');
    else {
      const evidence=last.evidence?JSON.parse(last.evidence):null;
      const score=evaluate(rows.filter(r=>r.source===last.source),evidence,now);
      verdict=buyingVerdict(score,evidence,now);
    }
    entries.push([id,{...verdict,link}]);
  }
  return Object.fromEntries(entries);
}
