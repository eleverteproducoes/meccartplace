// Compact read-only Home snapshot. Never initializes schema, checks a provider,
// writes to D1 or authorizes review/publication. Keep the original detail gates.
import { readCollectionHealth } from './collection-health.js';

export const COMMAND_CENTER_ORIGIN='https://feature-control-theme.meccartplace.pages.dev';
export const COMMAND_CENTER_QUERY_LIMIT=16;
const READ_ROWS=501, REVIEW_ROWS=100;
const priceHref='/admin/aprovacoes?aba=erp#fila-hoje';
const approvalHref='/admin/aprovacoes#approval-overview';
const publicationHref='/admin/publicacao#decisoes-publicacao';
const agentsHref='/admin/revisoes#ocorrencias';
const linksHref='/admin/marketing#links-afiliado';
const metricsHref='/admin/marketing#desempenho';
const detailERP=x=>'/admin/aprovacoes?'+new URLSearchParams({aba:'erp',decisao:x})+'#erp-decisions-tab';
const detailProposal=x=>'/admin/revisoes?'+new URLSearchParams({id:x,exata:'1'})+'#propostas';
const detailCEO=x=>'/admin/sala?'+new URLSearchParams({proposta:x})+'#deliberacoes';
const available=(value,note)=>({state:'available',value,note});
const unavailable=note=>({state:'unavailable',value:null,note});
const clean=(v,max=110)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/https?:\/\/[^\s]+/gi,'[link]').trim().slice(0,max):'';
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=128&&!/[\u0000-\u001f\u007f]/.test(x);
const validUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
const displayDate=value=>{
  const n=typeof value==='number'?value:typeof value==='string'?Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)?value.replace(' ','T')+'Z':value):NaN;
  return Number.isFinite(n)&&n>0&&Math.abs(n)<8640000000000000?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(n)):null;
};
const timestampNote=value=>{const display=displayDate(value);return display?' · Registro '+display:'';};
function assertSiteRow(row){
  // Public readSite has fallback defaults and a CREATE on missing schema. Home cannot
  // treat either unknown catalogue or an invalid snapshot as zero active/critical products.
  if(!row||!Number.isSafeInteger(row.revision)||row.revision<0||typeof row.content!=='string'||row.content.length>400000)throw Error('Catalog unavailable');
  const {products}=JSON.parse(row.content);
  if(!Array.isArray(products)||products.length>100)throw Error('Catalog unavailable');
  const ids=new Set();
  for(const p of products){
    if(!p||!validId(p.id)||ids.has(p.id)||typeof p.visible!=='boolean'||!clean(p.name)||typeof p.link!=='string'||p.link.length>1000||!validUrl(p.link))throw Error('Catalog unavailable');
    ids.add(p.id);
  }
}

// Defensive facade exposes only SELECT results, with fixed request budgets.
// The imported health reader makes up to 13 SELECTs (including official/manual identity readiness and bounded observations); its optional table catches / legacy
// CREATE fallback cannot silently convert an error to evidence. Every failure here
// marks the health source unavailable; generic errors suppress fallback writes.
function readOnly(db){
  let queries=0;
  const safeError=()=>Error('Fonte de leitura indisponível.');
  const validQuery=sql=>typeof sql==='string'&&/^\s*(?:SELECT\b|WITH active AS \(SELECT\b)/i.test(sql)&&!/[;]|--|\/\*/.test(sql)&&
    !/\b(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|PRAGMA|ATTACH|DETACH|VACUUM|ANALYZE|REINDEX)\b/i.test(sql);
  const prepare=sql=>{
    if(!validQuery(sql))throw safeError();
    const bindStatement=args=>({
      bind(...next){return bindStatement(next);},
      async first(){return execute('first',sql,args);},
      async all(){return execute('all',sql,args);}
    });
    return bindStatement([]);
  };
  async function execute(method,sql,args){
    if(++queries>COMMAND_CENTER_QUERY_LIMIT)throw safeError();
    try{
      // The queries are fixed server code; never accept a query/limit from the request.
      // A result exceeding the explicit bound cannot be used as a complete count.
      const bounded=method==='all'&&!/\bLIMIT\s+\d+\s*$/i.test(sql)?sql+' LIMIT '+READ_ROWS:sql;
      let stmt=db.prepare(bounded);if(args.length)stmt=stmt.bind(...args);
      const result=await stmt[method]();
      if(method==='all'&&(!Array.isArray(result?.results)||result.results.length>=READ_ROWS))throw safeError();
      if(method==='first'&&sql==='SELECT revision, content FROM site_versions ORDER BY revision DESC LIMIT 1')assertSiteRow(result);
      if(method==='first'&&sql==='SELECT status,finished,offers FROM automation_state WHERE id=1'&&result?.offers!=null){
        if(typeof result.offers!=='string'||result.offers.length>150000)throw safeError();
        const parsed=JSON.parse(result.offers);if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw safeError();
      }
      return result;
    }catch{throw safeError();}
  }
  return {prepare};
}

const proposalsSQL=`SELECT id,substr(title,1,120) AS title,kind,status,created_at FROM ai_proposals
 WHERE status IN ('awaiting_review','approved','executive_review') ORDER BY created_at,id LIMIT 101`;
const erpSQL=`SELECT id,department,reference_id,created_at FROM decision_logs
 WHERE outcome_status='pending' ORDER BY created_at,id LIMIT 101`;
const agentsSQL=`SELECT id,substr(name,1,120) AS name,status FROM ai_agents
 WHERE enabled=1 AND status IN ('error','blocked') ORDER BY status,id LIMIT 101`;
const kindLabels={update_image:'Imagem',add_gallery_images:'Galeria',create_product:'Produto',update_product:'Produto',update_seo:'SEO',seo_guide:'Guia SEO',social_creative:'Criativo',campaign_draft:'Campanha',organic_editorial:'Conteúdo editorial',social_reply:'Resposta nas redes',council_decision:'Conselho'};
async function sample(read,sql){
  try{
    const rows=(await read.prepare(sql).all()).results;
    if(rows.some(x=>!validId(x.id)))return {rows:[],complete:false};
    return {rows:rows.slice(0,REVIEW_ROWS),complete:rows.length<=REVIEW_ROWS};
  }catch{return {rows:[],complete:false};}
}
const criticalLabels={failed:'Última tentativa com falha',never:'Sem tentativa registrada',unverified:'Sem conferência válida',over24h:'Última conferência há mais de 24h'};
async function priceHealth(read,now){
  try{
    const health=await readCollectionHealth(read,now,{requireOfficialIdentity:true});
    if(health.status!=='available'||!Array.isArray(health.items))throw Error('Evidence unavailable');
    const priority={failed:0,unverified:1,never:2,over24h:3};
    const critical=health.items.filter(x=>Object.hasOwn(criticalLabels,x.status)).sort((a,b)=>priority[a.status]-priority[b.status]);
    return {count:available(critical.length,'Falha, nunca coletado, sem conferência válida ou última conferência há mais de 24h. Não valida aptidão comercial.'),critical};
  }catch{return {count:unavailable('Cobertura da coleta ou catálogo indisponível; não foi possível calcular preços críticos.'),critical:[]};}
}

export async function readCommandCenterQueue(db,now=Date.now()){
  const read=readOnly(db);
  const [health,proposals,erp,agents]=await Promise.all([priceHealth(read,now),sample(read,proposalsSQL),sample(read,erpSQL),sample(read,agentsSQL)]);
  const notes=['Somente leitura. A Central de Aprovações verifica versões, evidências, permissões e duplicidades antes de qualquer decisão.'];
  const reviewComplete=proposals.complete&&erp.complete&&agents.complete;
  const knownSources=[['propostas',proposals],['ERP',erp],['ocorrências',agents]];
  const missingSources=knownSources.filter(([,v])=>!v.complete).map(([k])=>k);
  const reviewItems=reviewComplete?available(proposals.rows.length+erp.rows.length+agents.rows.length,
    'Ocorrências brutas em revisão/aprovadas pelo fluxo/conselho, ERP pendente e falhas ativas; sem deduplicação, não equivale à fila elegível.'):
    unavailable('Cobertura incompleta de '+missingSources.join(', ')+'. A fila pode conter outros registros.');
  if(!reviewComplete)notes.push('Consulta limitada a 100 registros por fonte; dados não confirmados ou acima do limite deixam a contagem indisponível.');
  const publications=unavailable('Aptidão para publicação exige os vínculos, evidências e versão exata na Sala. Não calculada nesta leitura.');
  notes.push('Publicação não inferida a partir de estados reviewed/applied. A conferência original permanece obrigatória.');
  const tasks=[],alerts=[];
  const task=(title,meta,url)=>tasks.push({title,meta,url});
  const alert=(title,reason,url,urgent)=>alerts.push({title,reason,url,urgent});
  // At most eight observed operational occurrences; navigation shortcuts never become tasks.
  // Each action is navigation only. No link carries an approval command/fingerprint.
  for(const row of agents.rows.slice(0,2)){
    const title=clean(row.name)||'Agente';const reason=row.status==='blocked'?'Execução bloqueada':'Falha na execução';
    task(title,reason+' · Confira a ocorrência original.',agentsHref);alert(title,reason,agentsHref,true);
  }
  if(agents.rows.length>2)alert('Outras ocorrências registradas','Abra as ocorrências para conferir todos os agentes observados.',agentsHref,true);
  for(const row of health.critical.slice(0,2)){
    const title=clean(row.name)||'Produto';const reason=criticalLabels[row.status];
    task(title,reason+' · Abra a conferência de preço.',priceHref);
    if(row.status==='failed')alert(title,reason,priceHref,true);
  }
  if(health.count.state==='unavailable')alert('Preços indisponíveis',health.count.note,priceHref,false);
  const choices=[];
  for(const row of erp.rows.slice(0,2))choices.push({priority:0,title:row.department==='pricing'?'Cotação pendente no ERP':'Decisão pendente no ERP',meta:'Confira o registro e a evidência exatos'+timestampNote(row.created_at)+'.',url:detailERP(row.id)});
  for(const row of proposals.rows.slice(0,2)){
    const ceo=row.status==='executive_review';const type=Object.hasOwn(kindLabels,row.kind)?kindLabels[row.kind]:'Proposta';
    // Do not expose reply contents or infer an approval from a raw status/title.
    choices.push({priority:1,title:ceo?'Deliberação executiva pendente':row.kind==='social_reply'?type:clean(row.title)||type,
      meta:type+' · Registro pendente; abra a versão original'+timestampNote(row.created_at)+'.',url:ceo?detailCEO(row.id):detailProposal(row.id)});
  }
  for(const item of choices.sort((a,b)=>a.priority-b.priority))if(tasks.length<8)task(item.title,item.meta,item.url);
  if(!reviewComplete)alert('Central de Aprovações',reviewItems.note,approvalHref,false);
  const publicationAlert={title:'Publicação não verificada',reason:publications.note,url:publicationHref,urgent:false};
  const shortcuts=[{title:'Central de Aprovações',url:approvalHref},{title:'Sala de Publicação',url:publicationHref},
    {title:'Links de afiliado',url:linksHref},{title:'Desempenho',url:metricsHref}];
  const counts={criticalPrices:health.count,reviewItems,publications};
  return {version:1,observedAt:now,counts,tasks:tasks.slice(0,8).map((x,i)=>({rank:i+1,...x})),alerts:[...alerts.slice(0,5),publicationAlert],shortcuts,
    partial:Object.values(counts).some(x=>x.state==='unavailable'),notes};
}
