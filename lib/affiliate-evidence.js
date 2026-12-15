const DAY=86400000;
const date=ms=>new Date(ms).toISOString().slice(0,10);

export async function affiliateEvidence(db,now=Date.now()){
 try{
  const from=date(now-29*DAY),until=date(now);
  const {results}=await db.prepare(`WITH active_labels AS (
     SELECT campaign_id,COUNT(*) AS count FROM affiliate_campaign_labels GROUP BY campaign_id
   ), reports AS (
     SELECT l.campaign_id,COUNT(CASE WHEN a.status='approved' AND a.amount_cents>0 THEN 1 END) AS approved,
      SUM(CASE WHEN a.status='approved' THEN a.amount_cents ELSE 0 END) AS approvedCents,
      COUNT(CASE WHEN a.status='pending' THEN 1 END) AS pending,COUNT(CASE WHEN a.status='reversed' THEN 1 END) AS reversed
     FROM affiliate_commissions a JOIN affiliate_campaign_labels l USING(partner,label)
     WHERE a.reported_on BETWEEN ? AND ? GROUP BY l.campaign_id
   ), clicks AS (
     SELECT m.campaign,SUM(CASE WHEN m.event='view' THEN m.total ELSE 0 END) AS views,
      SUM(CASE WHEN m.event<>'view' THEN m.total ELSE 0 END) AS clicks
     FROM marketing_metrics m JOIN marketing_campaigns c ON c.id=m.campaign
     WHERE m.day BETWEEN ? AND ? AND (m.event='view' OR c.target IN ('catalog',m.event))
     GROUP BY m.campaign
   ) SELECT l.campaign_id AS campaignId,l.count AS labels,COALESCE(r.approved,0) AS approved,
    COALESCE(r.approvedCents,0) AS approvedCents,COALESCE(r.pending,0) AS pending,COALESCE(r.reversed,0) AS reversed,
    COALESCE(k.views,0) AS views,COALESCE(k.clicks,0) AS clicks FROM active_labels l
    LEFT JOIN reports r USING(campaign_id) LEFT JOIN clicks k ON k.campaign=l.campaign_id
    ORDER BY approvedCents DESC, l.campaign_id LIMIT 12`).bind(from,until,from,until).all();
  return results||[];
 }catch{return null;}
}

export function evidenceBrief(rows){
 if(!rows?.length)return 'Afiliados: vincule as etiquetas das campanhas e importe o relatório antes de avaliar retorno.';
 const total=rows.reduce((a,r)=>({approved:a.approved+r.approved,pending:a.pending+r.pending,reversed:a.reversed+r.reversed}),{approved:0,pending:0,reversed:0});
 if(!total.approved)return 'Afiliados: nenhuma comissão positiva aprovada no período. Não recomendar mídia paga com base em cliques.';
 return `Afiliados (até 12 campanhas, 30 dias): ${total.approved} aprovada(s), ${total.pending} pendente(s), ${total.reversed} estornada(s). Compare atribuição, custos e retorno antes de sugerir mídia paga; aprovação não equivale a caixa recebido.`;
}
