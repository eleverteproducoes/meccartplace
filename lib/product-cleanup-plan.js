// Inventory only; no purge contract, no schema initialization, no dynamic SQL.
import {readEditorReleaseBase,editorProductFingerprint} from './site-editor-release.js';
import {selectOnlyDb} from './operator-queue.js';

export const cleanupProductId=id=>typeof id==='string'&&/^(lattafa-yara|lattafa-asad|redmi-buds-6-play|apple-usb-c-20w|p-[a-f0-9]{20})$/.test(id);
const direct=(label,kind,table,column='product_id')=>({label,kind,sql:'SELECT count(*) AS n FROM '+table+' WHERE '+column+'=?'});
// Candidate counts are an inventory, never a promise that a row can be deleted.
// Related receipts or shared records may require permanent preservation.
const inventory=[
 direct('Tentativas de coleta','candidate','price_collection_attempts'),
 direct('Histórico de cotações','review','offer_price_history'),
 {label:'Fontes ligadas às cotações',kind:'review',sql:'SELECT count(*) AS n FROM offer_price_sources s WHERE EXISTS(SELECT 1 FROM offer_price_history h WHERE h.observation_id=s.observation_id AND h.product_id=?)'},
 direct('Monitor diário','candidate','offer_monitor_daily'),
 direct('Conferências de referência','candidate','offer_reference_checks'),
 direct('Comparações de oferta','candidate','offer_cloud_comparisons'),
 direct('Confiança da loja','candidate','store_trust_audits'),
 direct('Fontes alternativas','candidate','offer_fallback_sources'),
 direct('Pesquisa de produto','candidate','ai_product_research'),
 direct('Criativos','review','ai_creatives'),
 direct('Solicitações de criativos','review','ai_creative_requests'),
 direct('Comprovantes manuais','preserve','browser_manual_checks'),
 direct('Identidades oficiais','preserve','official_price_identities'),
 direct('Recibos ERP','preserve','erp_price_review_audit'),
 direct('Vínculos verificados','preserve','affiliate_release_links'),
 direct('Recibos humanos de vínculos','preserve','human_link_receipts'),
 direct('Histórico de tarefas pós-publicação','preserve','site_release_outbox'),
 {label:'Versões publicadas contendo o produto',kind:'preserve',sql:"SELECT count(*) AS n FROM site_versions v WHERE EXISTS (SELECT 1 FROM json_each(v.content,'$.products') p WHERE json_extract(p.value,'$.id')=?)"},
 {label:'Propostas com referência direta',kind:'review',sql:"SELECT count(*) AS n FROM ai_proposals WHERE json_extract(payload_json,'$.productId')=?"},
 {label:'Campanhas com alvo exato',kind:'review',sql:"SELECT count(*) AS n FROM marketing_campaigns WHERE target=?"},
];

async function count(db,sql,id){
 try{
  const n=(await db.prepare(sql).bind(id).first())?.n;
  return Number.isSafeInteger(n)&&n>=0?n:null;
 }catch{return null;}
}
export async function productCleanupPlan(rawDb,id){
 if(!cleanupProductId(id))return {status:400,error:'Identificador inválido.'};
 const db=selectOnlyDb(rawDb);
 const base=await readEditorReleaseBase(db);
 if(!base.content||base.site.revision<1)throw Error('No confirmed catalog');
 const p=base.site.products.find(p=>p.id===id);
 if(!p)return {status:404,error:'Produto ausente no catálogo vigente.'};
 if(p.visible)return {status:409,error:'O produto ainda está visível na vitrine. Oculte e publique primeiro.'};
 const groups=[];
 for(const {label,kind,sql} of inventory){
  const n=await count(db,sql,id);
  groups.push({label,kind,count:n,state:n===null?'unavailable':'known'});
 }
 // Active associations are warnings for future cleanup; they do not publish or delete.
 const pending=await count(db,"SELECT count(*) AS n FROM site_release_outbox WHERE product_id=? AND state IN ('pending','running','retry','failed')",id);
 const blockers=[...(pending===null?['Fila pós-publicação não confirmada.']:pending?['Existem '+pending+' tarefas pós-publicação abertas ou falhas.']:[]),
  'Dependências de recibos, mídia, guias, finanças e outras filas exigem revisão antes da limpeza.'];
 const now=await readEditorReleaseBase(db);
 if(now.site.revision!==base.site.revision||now.content!==base.content||now.releaseFingerprint!==base.releaseFingerprint)
  return {status:409,error:'A versão da vitrine mudou durante a consulta. Recarregue e confira novamente.'};
 return {status:200,body:{
  product:{id:p.id,name:p.name,currentState:'hidden'},siteRevision:base.site.revision,
  productFingerprint:await editorProductFingerprint(base.site.revision,p),releaseFingerprint:base.releaseFingerprint,
  checkedAt:Date.now(),coverage:groups.some(g=>g.count===null)||pending===null?'partial':'listed',
  groups,blockers,canPrepareRemoval:true,canCleanup:false,
  reason:'Prévia limitada aos registros listados. Nenhuma exclusão é executada. Versões, recibos, vínculos e outros históricos protegidos serão preservados. A limpeza de dados operacionais exige nova revisão, backup e autorização.'
 }};
}