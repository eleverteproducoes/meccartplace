import { MARKET_PREVIEW, enabled as radarEnabled, safeSource } from './market-radar.js';

const DAY=86400000;
const num=(s,n=120)=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').slice(0,n):'';
const qty=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max&&Math.abs(Math.round(v*100)-v*100)<1e-7;
const period=(col)=>col+'>=? AND '+col+'<?';
const opLabels={gte:'pelo menos',lte:'no máximo'};
const counter=(label,source,area,sql)=>({label,source,area,method:'auto',max:100000,unit:'registros',sql});
const manual=(label,source,unit='registros',max=100000)=>({label,source,unit,max,method:'manual'});

const profiles={
 researcher:{label:'Lívia',role:'Mercado e tendências',focus:'Que temas crescem fora do catálogo, e quais sinais contradizem a hipótese?',limit:'Busca, notícia e cliques não medem vendas.',
  metrics:{
   market_closed:counter('Hipóteses de mercado apuradas com série','Radar de Mercado','/admin/mercado-radar',`SELECT COUNT(*) AS n FROM market_forecasts WHERE status IN ('met','not_met') AND ${period('settled_at')}`),
   demand_requests:manual('Pedidos espontâneos de link','Funil orgânico: solicitações distintas, sem voto de enquete ou clique de teste.'),
  },example:'Vamos conseguir apurar pelo menos uma tese fora do catálogo neste período?'},
 priceintel:{label:'Lucas',role:'Preços e ofertas',focus:'Há cobertura de cotações suficiente para comparar a mesma variante ao longo do tempo?',limit:'Cotação histórica não é confirmação de preço, estoque ou frete agora.',
  metrics:{
   priced_products:counter('Produtos com cotação registrada','Histórico de cotações','/admin/ofertas',`SELECT COUNT(DISTINCT product_id) AS n FROM offer_price_history WHERE amount>0 AND ${period('checked_at')}`),
   real_price_drop:manual('Queda comparável no preço da variante','Duas cotações da mesma variante, fornecedor e condições comparáveis.','%',100),
  },example:'Teremos cotações registradas de pelo menos dois produtos distintos?'},
 producthunter:{label:'Caio',role:'Produtos, variantes e imagens',focus:'Que itens merecem pesquisa e quais têm ficha verificável da variante certa?',limit:'Pesquisa não libera catálogo; correspondência de imagem e direitos seguem separados.',
  metrics:{
   researched:counter('Produtos com pesquisa concluída','Relatórios de produto (equipe)','/admin/recomendacoes',`SELECT COUNT(DISTINCT product_id) AS n FROM ai_product_research WHERE status='ok' AND ${period('researched_at')}`),
   source_matches:manual('Variantes confirmadas por fonte primária','Ficha do fabricante e identificação inequívoca da variante.'),
  },example:'Conseguiremos concluir a pesquisa de pelo menos um produto?'},
 copywriter:{label:'Maya',role:'Criação, marca e redes',focus:'Que direção criativa prende atenção e continua fiel à ficha?',limit:'Aprovação, retenção e alcance não são comissão; comparar a mesma rede e período.',
  metrics:{
   creative_drafts:counter('Montagens criadas no Estúdio','Estúdio da Maya','/admin/criativos',`SELECT COUNT(*) AS n FROM ai_creatives WHERE ${period('created_at')}`),
   retention:manual('Retenção do criativo no ponto combinado','Insights da rede: defina o segundo ou a conclusão do vídeo, o denominador e a peça antes do teste.','%',100),
  },example:'O próximo Reel terá retenção de pelo menos 35% aos 3 segundos?'},
 publisher:{label:'Helena',role:'Revisão editorial e SEO',focus:'Os materiais chegam prontos para revisão ou repetem os mesmos erros de texto e fonte?',limit:'Uma revisão registrada não comprova ganho de posição no Google.',
  metrics:{
   seo_proposals:counter('Propostas editoriais/SEO registradas','Fila de revisão','/admin/revisoes',`SELECT COUNT(*) AS n FROM ai_proposals WHERE author_id='publisher' AND kind IN ('update_seo','seo_guide') AND ${period('created_at')}`),
   editorial_firstpass:manual('Materiais aceitos sem correção','Histórico de revisão: conte apenas a primeira submissão de cada peça.','%',100),
  },example:'Pelo menos 70% das primeiras submissões passarão sem correção editorial?'},
 analyst:{label:'Rafaela',role:'Resultados e operação',focus:'Os sinais de atenção viram resultado atribuído? O que ainda não dá para concluir?',limit:'Não misture tráfego de teste, pedidos espontâneos, comissões pendentes e dinheiro recebido.',
  metrics:{
   closed_trials:manual('Testes apurados com amostra mínima','Caderno de Experimentos: mesmos critérios e identificação do controle.'),
   received:manual('Comissões recebidas e conciliadas','Financeiro: apenas comissões recebidas, sem pendentes ou estornos.','R$',1000000),
   agent_runs:counter('Relatórios da analista com execução OK','Registros da equipe','/admin/equipe#diario',`SELECT COUNT(*) AS n FROM ai_logs WHERE agent_id='analyst' AND status='ok' AND ${period('created_at')}`),
  },example:'Conseguiremos apurar pelo menos uma comparação orgânica com amostra suficiente?'},
 siteeditor:{label:'Sofia',role:'Vitrine e execução',focus:'As correções aprovadas chegam à vitrine e a versão nova pode ser verificada?',limit:'Uma revisão da vitrine não comprova publicação nas redes.',
  metrics:{
   site_versions:counter('Revisões da vitrine registradas','Auditoria de versões do site','/admin/publicacao',`SELECT COUNT(*) AS n FROM publication_audit WHERE ${period('published_at')}`),
   verified_changes:manual('Mudanças aprovadas e verificadas na tela','Histórico de produção no ambiente autorizado, com evidência da versão antes e depois.'),
  },example:'Quantas mudanças aprovadas vamos conferir na própria vitrine?'},
 partnerhunter:{label:'Gabriel',role:'Parcerias e atribuição',focus:'Quais programas estão prontos para testar e quais ainda têm condições não confirmadas?',limit:'Link conferido não implica comissão nem aprovação de uma plataforma.',
  metrics:{
   link_proofs:counter('Destinos de afiliado distintos conferidos','Provas de link no painel','/admin/marketing#links-afiliado',`SELECT COUNT(DISTINCT listing) AS n FROM affiliate_release_links WHERE listing<>'' AND ${period('verified_at')}`),
   program_verified:manual('Programas com condições oficialmente conferidas','Termos vigentes do parceiro, elegibilidade, atribuição e comissão verificadas.'),
  },example:'Teremos pelo menos dois destinos exatos de afiliado conferidos?'},
 ceo:{label:'CEO',role:'Conselho e decisões',focus:'As apostas foram medidas e que decisões precisam ser revistas?',limit:'Parecer não substitui aprovação humana nem libera gasto ou publicação.',
  metrics:{
   reviewed:counter('Propostas com parecer executivo registrado','Sala do Conselho','/admin/sala',`SELECT COUNT(DISTINCT proposal_id) AS n FROM ai_ceo_reviews WHERE ${period('reviewed_at')}`),
   assumptions_revisited:manual('Hipóteses revisitadas com evidência contrária','Diário de decisões: registre a previsão original, resultado e o que mudaria a decisão.'),
  },example:'Pelo menos uma aposta importante será revista com um contraponto verificável?'},
};
const suggested={
 researcher:['market_closed',1], priceintel:['priced_products',2],producthunter:['researched',1],
 copywriter:['retention',35],publisher:['editorial_firstpass',70],analyst:['closed_trials',1],
 siteeditor:['verified_changes',2],partnerhunter:['link_proofs',2],ceo:['assumptions_revisited',1],
};
export const radarIds=Object.keys(profiles);
const own=(obj,k)=>typeof k==='string'&&Object.hasOwn(obj,k);
export const radarAgent=key=>own(profiles,key)?profiles[key]:null;
const metricFor=(id,key)=>own(radarAgent(id)?.metrics||{},key)?profiles[id].metrics[key]:null;
const safeId=id=>typeof id==='string'&&/^ar-[0-9a-f-]{36}$/.test(id);
export function scopeUrl(raw){
 if(typeof raw==='string'&&/^\/admin\/(?:mercado-radar|ofertas|recomendacoes|criativos|revisoes|financeiro|marketing|equipe|publicacao|parceiros|sala)(?:#[a-z0-9-]{1,70})?$/.test(raw))return raw;
 return safeSource(raw);
}
async function sample(db,m,from,to){
 if(m?.method!=='auto')return null;
 try{
  const r=await db.prepare(m.sql).bind(from,to).first();
  return Number.isSafeInteger(r?.n)&&r.n>=0?r.n:null;
 }catch{return null;}
}
export function publicRole(id){
 const role=radarAgent(id);if(!role)return null;
 const {metrics,...rest}=role;
 const [metric,target]=suggested[id];
 return {id,...rest,suggestion:{metric,target,direction:'gte',days:7},metrics:Object.entries(metrics).map(([key,{sql:_private,...m}])=>({key,...m}))};
}
export async function ensureAgentRadars(db){
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS role_forecasts (
   id TEXT PRIMARY KEY,agent_id TEXT NOT NULL,title TEXT NOT NULL,metric TEXT NOT NULL,direction TEXT NOT NULL,
   target REAL NOT NULL,from_at INTEGER NOT NULL,due_at INTEGER NOT NULL,status TEXT NOT NULL,
   observed REAL,settled_at INTEGER,measured_url TEXT,measured_note TEXT,baseline REAL
  )`),
  db.prepare('CREATE INDEX IF NOT EXISTS role_forecast_due ON role_forecasts(status,due_at)'),
  db.prepare('CREATE INDEX IF NOT EXISTS role_forecast_agent ON role_forecasts(agent_id,from_at DESC)'),
  db.prepare(`CREATE TABLE IF NOT EXISTS role_radar_notes (
   id TEXT PRIMARY KEY,forecast_id TEXT NOT NULL,agent_id TEXT NOT NULL,kind TEXT NOT NULL,
   note TEXT NOT NULL,url TEXT NOT NULL,recorded_at INTEGER NOT NULL,UNIQUE(forecast_id,kind,url,note)
  )`),
 ]);
}
export async function roleRadarData(db,id,now=Date.now()){
 await ensureAgentRadars(db);
 const role=publicRole(id),totals=(await db.prepare("SELECT agent_id,SUM(status='pending') AS opened,SUM(status IN ('met','not_met')) AS evaluated FROM role_forecasts GROUP BY agent_id").all()).results;
 if(!role)return {roles:radarIds.map(publicRole),totals};
 const [predictions,notes,signals]=await Promise.all([
  db.prepare('SELECT * FROM role_forecasts WHERE agent_id=? ORDER BY from_at DESC,id LIMIT 30').bind(id).all(),
  db.prepare('SELECT * FROM role_radar_notes WHERE agent_id=? ORDER BY recorded_at DESC LIMIT 240').bind(id).all(),
  Promise.all(role.metrics.filter(m=>m.method==='auto').map(async m=>({metric:m.key,from:now-7*DAY,to:now,value:await sample(db,metricFor(id,m.key),now-7*DAY,now)}))),
 ]);
 return {roles:radarIds.map(publicRole),role,totals,signals,predictions:predictions.results.map(f=>({...f,
  notes:notes.results.filter(n=>n.forecast_id===f.id)}))};
}
export async function openRoleForecast(db,id,input,now=Date.now()){
 const m=metricFor(id,input?.metric),title=num(input?.title,220),days=input?.days;
 if(!m||!own(opLabels,input?.direction)||title.length<12||![7,14,28].includes(days)||!qty(input.target,m.max)
  ||(m.unit==='registros'&&!Number.isInteger(input.target)))return false;
 const baseline=await sample(db,m,now-days*DAY,now),status='pending';
 const added=await db.prepare(`INSERT INTO role_forecasts (id,agent_id,title,metric,direction,target,from_at,due_at,status,baseline)
  SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM role_forecasts WHERE agent_id=? AND status='pending')<10
  AND NOT EXISTS (SELECT 1 FROM role_forecasts WHERE agent_id=? AND status='pending' AND metric=? AND title=?)`)
  .bind('ar-'+crypto.randomUUID(),id,title,input.metric,input.direction,input.target,now,now+days*DAY,status,baseline,id,id,input.metric,title).run();
 return Boolean(added.meta.changes);
}
export async function noteRoleForecast(db,id,body,now=Date.now()){
 const note=num(body?.note,430),url=scopeUrl(body?.url);
 if(!safeId(body?.id)||!radarAgent(id)||!['fact','signal','against'].includes(body.kind)||note.length<10||!url)return false;
 const saved=await db.prepare(`INSERT OR IGNORE INTO role_radar_notes (id,forecast_id,agent_id,kind,note,url,recorded_at)
  SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM role_forecasts WHERE id=? AND agent_id=?)
  AND (SELECT COUNT(*) FROM role_radar_notes WHERE forecast_id=?)<8`)
  .bind(crypto.randomUUID(),body.id,id,body.kind,note,url,now,body.id,id,body.id).run();
 return Boolean(saved.meta.changes);
}
const verdict=(row,value)=>row.direction==='gte'?(value>=row.target?'met':'not_met'):(value<=row.target?'met':'not_met');
export async function measureRoleForecast(db,id,body,now=Date.now()){
 if(!safeId(body?.id)||!radarAgent(id))return false;
 const f=await db.prepare('SELECT * FROM role_forecasts WHERE id=? AND agent_id=?').bind(body.id,id).first();
 const m=metricFor(id,f?.metric),url=scopeUrl(body?.url),note=num(body?.note,430);
 if(!f||!['pending','inconclusive'].includes(f.status)||m?.method!=='manual'||now<f.due_at||!url||!qty(body.value,m.max)
  ||(m.unit==='registros'&&!Number.isInteger(body.value))||body.attested!==true||note.length<20)return false;
 const r=await db.prepare(`UPDATE role_forecasts SET status=?,observed=?,settled_at=?,measured_url=?,measured_note=?
  WHERE id=? AND agent_id=? AND status IN ('pending','inconclusive')`)
  .bind(verdict(f,body.value),body.value,now,url,note,f.id,id).run();
 return Boolean(r.meta.changes);
}
export async function settleRoleRadar(db,now=Date.now()){
 await ensureAgentRadars(db);
 const {results}=await db.prepare("SELECT * FROM role_forecasts WHERE status='pending' AND due_at<=? ORDER BY due_at LIMIT 9").bind(now).all();
 for(const f of results){
  const m=metricFor(f.agent_id,f.metric);
  // A source absent at registration cannot silently produce a zero outcome after it is initialized.
  const value=m?.method==='auto'&&f.baseline!==null?await sample(db,m,f.from_at,f.due_at):null;
  await db.prepare(`UPDATE role_forecasts SET status=?,observed=?,settled_at=?,measured_url=?
   WHERE id=? AND status='pending'`).bind(value===null?'inconclusive':verdict(f,value),value,now,value===null?null:m.area,f.id).run();
 }
 return true;
}
export async function tickRoleRadar(env,now=Date.now()){
 if(radarEnabled(env)&&env.TRAFFIC_DB)await settleRoleRadar(env.TRAFFIC_DB,now);
}
export async function roleRadarContext(env,id,now=Date.now()){
 if(!radarEnabled(env)||!env.TRAFFIC_DB||!radarAgent(id))return undefined;
 const {role,signals,predictions}=await roleRadarData(env.TRAFFIC_DB,id,now);
 const name=m=>role.metrics.find(k=>k.key===m)?.label||m;
 // Never forward evidence notes, headlines, user text or URLs to downstream prompting.
 return {focus:role.focus,limit:role.limit,rule:'Use apenas como contexto de pesquisa; não invente resultado nem autorize ação.',
  signals:signals.map(m=>({metric:name(m.metric),value:m.value,windowDays:7})),
  open:predictions.filter(f=>f.status==='pending').slice(0,4).map(f=>({metric:name(f.metric),target:f.target,
   direction:opLabels[f.direction],due:new Date(f.due_at).toISOString().slice(0,10)})),
  recentOutcomes:predictions.filter(f=>f.status==='met'||f.status==='not_met').slice(0,4).map(f=>({
   metric:name(f.metric),target:f.target,value:f.observed,result:f.status==='met'?'critério atingido':'critério não atingido',
   method:metricFor(id,f.metric)?.method,dated:new Date(f.settled_at).toISOString().slice(0,10)}))};
}
export { MARKET_PREVIEW };
