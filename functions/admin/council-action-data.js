import { readSite } from '../../lib/site.js';
import { PREVIEW } from './affiliate-reconciliation.js';
const DAY=86400000;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});

export function councilActions(price,paid){
 return [
  {kind:'educational',status:'review',reason:'Revisar conteúdo educativo sem alegações não verificadas. A publicação é manual.'},
  {kind:'price_claim',status:price?'review':'hold',reason:price
    ? 'O anúncio exato da vitrine tem cotação recente e forma de pagamento confirmada. Confira a validade antes de aprovar.'
    : 'Sem cotação recente do anúncio exato da vitrine com pagamento confirmado. Não divulgar preço.'},
  {kind:'paid',status:paid>=2?'review':'hold',reason:paid>=2
    ? 'Ao menos duas campanhas têm comissão aprovada e conciliada. Ainda confira regras, margem e limite de perda. Isso não autoriza gasto.'
    : 'Aguardando comissão aprovada e conciliada em pelo menos duas campanhas do produto nos últimos 30 dias. Cliques e pendências não bastam.'},
 ];
}

export async function onRequestGet({env,request}){
 if(new URL(request.url).origin!==PREVIEW)return json({error:'Fila disponível somente no Preview.'},404);
 const db=env.TRAFFIC_DB;if(!db)return json({error:'Banco indisponível.'},503);
 const now=Date.now();
 const from=new Date(now-29*DAY).toISOString().slice(0,10),to=new Date(now).toISOString().slice(0,10);
 try{
  const [site,price,paid]=await Promise.all([
   readSite(db),
   db.prepare(`SELECT DISTINCT q.product_id,q.affiliate_link,q.product_name
    FROM offer_cloud_comparisons q JOIN offer_reference_checks c
    ON c.product_id=q.product_id AND c.reference_url=q.reference_url AND c.checked_at=q.checked_at
    WHERE q.reference_url=q.affiliate_link AND q.checked_at BETWEEN ? AND ? AND q.amount>0
    AND c.amount=q.amount AND q.payment IN ('Pix','Boleto') AND c.result IN ('available','changed')`).bind(now-DAY,now).all().catch(()=>({results:[]})),
   db.prepare(`SELECT c.target AS product_id,COUNT(DISTINCT c.id) AS count
    FROM affiliate_commissions a JOIN affiliate_campaign_labels l USING(partner,label) JOIN marketing_campaigns c ON c.id=l.campaign_id
    WHERE a.status='approved' AND a.amount_cents>0 AND a.reported_on BETWEEN ? AND ? GROUP BY c.target`).bind(from,to).all().catch(()=>({results:[]})),
  ]);
  const priceSet=new Set(price.results.map(x=>JSON.stringify([x.product_id,x.affiliate_link,x.product_name])));
  const counts=new Map(paid.results.map(x=>[x.product_id,x.count]));
  const items=site.products.filter(p=>p.visible).map(p=>({productId:p.id,productName:p.name,
    actions:councilActions(priceSet.has(JSON.stringify([p.id,p.link,p.name])),counts.get(p.id)||0)}));
  return json({items,checkedAt:now});
 }catch{return json({error:'Fila de decisões indisponível.'},503);}
}
