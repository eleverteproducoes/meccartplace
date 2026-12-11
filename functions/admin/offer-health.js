import { officialSnapshot, verifiedOffers } from '../../lib/agent-policy.js';
import { state } from '../../lib/automation.js';
import { ensureMarketing } from '../../lib/marketing.js';
import { readSite } from '../../lib/site.js';
import { ensureTeam } from '../../lib/ai-team.js';

const headers={'Cache-Control':'no-store'};

export async function onRequestGet({env}) {
 const db=env.TRAFFIC_DB;
 try {
  const [site,monitor]=await Promise.all([readSite(db),state(db),ensureMarketing(db),ensureTeam(db)]);
  const now=Date.now();
  const [checks,campaigns,decisions]=await Promise.all([
   verifiedOffers(db,site,now,monitor),
   db.prepare('SELECT target,name,status,created FROM marketing_campaigns ORDER BY created DESC').all(),
   db.prepare(`SELECT json_extract(CASE WHEN json_valid(p.payload_json) THEN p.payload_json END,'$.productId') AS product_id,
     p.title,p.status,p.created_at,r.verdict,r.summary
     FROM ai_proposals p LEFT JOIN ai_ceo_reviews r ON r.proposal_id=p.id AND r.decision_status=p.status
     WHERE p.kind IN ('update_image','add_gallery_images','create_product','council_decision')
     ORDER BY p.created_at DESC`).all(),
  ]);
  const prices=new Map(checks.map(check=>[check.product.id,check]));
  const official=officialSnapshot(monitor,now);
  const offers=site.products.filter(p=>p.visible).map(({id,name,link})=>{
   const check=prices.get(id);
   const availability=check?.source==='official'?'Disponível na última consulta':'Disponibilidade a confirmar';
   let reason='';
   if(check?.source==='manual')reason='Preço registrado manualmente. Confirmação pelo monitor pendente.';
   else if(!check){
    if(!monitor.enabled)reason='Monitor desativado.';
    else if(monitor.status==='error')reason='A última consulta do monitor falhou.';
    else if(official[id]?.link && official[id].link!==link)reason='O link verificado difere do link da vitrine.';
    else if(!Object.keys(official).length && monitor.finished && now-monitor.finished>=3600000)reason='Verificação expirada.';
    else reason='Sem confirmação recente para este anúncio.';
   }
   return {id,name,link,amount:check?.amount??null,checkedAt:check?.checkedAt??null,
    source:check?.source??null,availability,reason,
    campaigns:campaigns.results.filter(row=>row.target===id).slice(0,5),
    decisions:decisions.results.filter(row=>row.product_id===id).slice(0,5)};
  });
  return Response.json({offers},{headers});
 } catch {
  return Response.json({error:'Saúde das ofertas indisponível.'},{status:503,headers});
 }
}
