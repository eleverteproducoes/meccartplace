import { hydrateSite } from './site.js';
import { initialSite } from './defaults.js';
import { productReference } from './reference-pilot.js';
import { today } from '../assets/finance-model.js';

const HOUR=3600000,DAY=24*HOUR;
const text=(s,n=100)=>typeof s==='string'?s.trim().replace(/\s+/g,' ').slice(0,n):'';
const v=(label,value,unit='')=>({label,value,unit});
const count=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const rows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
const bounded=(value,max=1e12)=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max?value:null;
const asFacts=(row,keys)=>keys.map(([label,key,unit=''])=>v(label,bounded(row?.[key]),unit));
const protocol=(label,url,rule)=>({label,url,rule});
const source=(id,label,url,ttl,limit,read)=>({id,label,url,maxAge:ttl*HOUR,limit,read});

const manufacturerFacts=async(db,now)=>{
 const row=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
 const site=row?hydrateSite(row.revision,JSON.parse(row.content)):initialSite;
 return site.products.map(productReference).filter(Boolean).slice(0,5)
  .flatMap(r=>r.facts.filter(f=>{const at=Date.parse(f.checkedOn+'T00:00:00Z');return at<=now&&at>now-180*DAY;}).map(f=>({...v(r.name,f.statement),citation:f.source,checkedOn:f.checkedOn}))).slice(0,12);
};
const PROFILES={
 researcher:{
  summary:'Tendências, sinais independentes, hipótese de mercado e evidência contrária.',
  protocols:[protocol('Google Trends · como interpretar a série','https://support.google.com/trends/answer/4365533?hl=pt-BR','Interesse de busca é relativo e não comprova compras; compare termos na mesma janela e região.'),
    protocol('Comex Stat · importação','https://www.gov.br/mdic/pt-br/assuntos/comercio-exterior/estatisticas/base-de-dados-bruta','Importação por código de mercadoria descreve a oferta agregada, não disponibilidade em loja.')],
  sources:[
   source('attention','Consultas em alta no Brasil','/admin/mercado-radar',12,'Volume de notícias e buscas não equivale a vendas.',async(db,now)=>{
    const r=await count(db,"SELECT status,observed,payload FROM market_radar_sources WHERE id='trends:br'");
    if(!r||r.status==='checking')return [];
    if(r.status==='unavailable')throw Error('upstream');
    if(r.status==='empty')return [];
    if(r.status!=='ok'||r.observed<now-12*HOUR)throw Error('upstream');
    const data=JSON.parse(r.payload||'[]');
    return data.slice(0,10).map(x=>({...v('Busca em alta',text(x.title)),checkedOn:x.date,citation:'https://trends.google.com/trending?geo=BR'}));
   }),
   source('market_outcomes','Apuração de hipóteses de mercado','/admin/mercado-radar',12,'Resultados são de critérios de pesquisa; não de vendas.',async db=>asFacts(await count(db,`SELECT
    SUM(status='pending') AS open,SUM(status='met') AS met,SUM(status='not_met') AS no,SUM(status='inconclusive') AS unsure FROM market_forecasts`),
    [['Abertas','open'],['Atingiram o critério','met'],['Não atingiram','no'],['Inconclusivas','unsure']])),
  ],
 },
 priceintel:{
  summary:'Histórico por oferta e variante, cobertura de cotações e alertas de fonte.',
  protocols:[protocol('Auditoria de preços','/admin/ofertas','Nunca trate uma observação histórica como preço vigente. Compare a variante e as condições do anúncio.')],
  sources:[
   source('quote_coverage','Cobertura de cotação · últimos 7 dias','/admin/ofertas',8,'Observações registradas, não disponibilidade nem promessa comercial.',async(db,now)=>asFacts(await count(db,
    'SELECT COUNT(*) AS observations,COUNT(DISTINCT product_id) AS products,MAX(checked_at) AS latest FROM offer_price_history WHERE amount>0 AND checked_at>=? AND checked_at<=?',now-7*DAY,now),
    [['Observações','observations'],['Produtos distintos','products']])),
   source('listing_audit','Conferência de anúncios · últimos 7 dias','/admin/ofertas',12,'Contagens de verificações; resultados indisponíveis não significam estoque zero.',async(db,now)=>asFacts(await count(db,
    "SELECT COUNT(*) AS checks,SUM(result IN ('gone','changed','unavailable')) AS attention FROM offer_reference_checks WHERE checked_at>=? AND checked_at<=?",now-7*DAY,now),
    [['Conferências','checks'],['Mudança, desaparecimento ou fonte indisponível','attention']])),
  ],
 },
 producthunter:{
  summary:'Identidade de produto, variante, ficha oficial e evidência de catálogo.',
  protocols:[protocol('Fabricante como referência','/admin/parceiros#selecao','Cruze variante exata e ficha do fabricante; título parecido ou foto parecida não bastam.')],
  sources:[
   source('manufacturer','Fichas do fabricante conferidas no piloto','/admin/criativos#ficha-criativa',24,'A ficha descreve o modelo; não dá direitos de foto nem verifica o anúncio.',manufacturerFacts),
   source('research_coverage','Pesquisa de produto · últimos 14 dias','/admin/recomendacoes',16,'A contagem indica cobertura do time, não aprovação de inclusão.',async(db,now)=>asFacts(await count(db,
    "SELECT COUNT(DISTINCT product_id) AS products,COUNT(*) AS reports FROM ai_product_research WHERE status='ok' AND researched_at>=? AND researched_at<=?",now-14*DAY,now),
    [['Produtos pesquisados','products'],['Relatórios concluídos','reports']])),
  ],
 },
 copywriter:{
  summary:'Fatos de produto, direções criativas, decisões de revisão e limites de reutilização.',
  protocols:[protocol('Direção de Reel · referência interna','/admin/criativos#direcao-maya','A animação explica a diferença. O texto nomeia o que o olho já entendeu; ilustração não é teste real.'),
   protocol('Material Symbols · ativos licenciados','https://developers.google.com/fonts/docs/material_symbols','Ícones têm licença Apache 2.0. Foto real de produto requer autorização separada.')],
  sources:[
   source('product_briefs','Fatos oficiais para criação','/admin/criativos#ficha-criativa',24,'Use só o fato para a variante exata e cite o fabricante.',manufacturerFacts),
   source('direction_reviews','Decisões criativas registradas','/admin/criativos#direcao-maya',12,'Escolha editorial não é retenção, alcance ou venda.',async db=>{
    const allowed={clareza:'Clareza sem som',gancho:'Gancho',ritmo:'Ritmo',fidelidade:'Fidelidade à ficha'};
    return (await rows(db,'SELECT reason,decision,COUNT(*) AS n FROM maya_direction_reviews GROUP BY reason,decision ORDER BY decision,reason LIMIT 12'))
     .filter(r=>Object.hasOwn(allowed,r.reason)&&['chosen','revision'].includes(r.decision))
     .map(r=>v(allowed[r.reason],r.n,r.decision==='chosen'?'escolhas':'pedidos de ajuste'));
   }),
  ],
 },
 publisher:{
  summary:'Histórico editorial e SEO técnico; revisões reais em vez de posição presumida.',
  protocols:[protocol('SEO · guia oficial','https://developers.google.com/search/docs/fundamentals/seo-starter-guide?hl=pt-br','Títulos e conteúdo devem descrever a página. Um ajuste técnico não prova melhora de posição.'),
   protocol('Revisão editorial','/admin/revisoes','Conferir a fonte e separar correção de texto de alegação comercial.')],
  sources:[
   source('seo_queue','Trabalho editorial/SEO · últimos 30 dias','/admin/revisoes',16,'São registros do painel, não métricas do Google Search Console.',async(db,now)=>asFacts(await count(db,`SELECT COUNT(*) AS total,
    SUM(status='awaiting_review') AS waiting,SUM(status='applied') AS applied FROM ai_proposals
    WHERE author_id='publisher' AND kind IN ('update_seo','seo_guide') AND created_at>=? AND created_at<=?`,now-30*DAY,now),
    [['Propostas','total'],['Aguardando revisão','waiting'],['Marcadas como aplicadas','applied']])),
   source('editorial_checks','Execuções da revisora · últimos 7 dias','/admin/equipe#diario',12,'Execução registrada não comprova auditoria externa.',async(db,now)=>asFacts(await count(db,
    "SELECT COUNT(*) AS runs,SUM(status IN ('warning','error','blocked')) AS alerts FROM ai_logs WHERE agent_id='publisher' AND created_at>=? AND created_at<=?",now-7*DAY,now),
    [['Execuções registradas','runs'],['Com alerta ou bloqueio','alerts']])),
  ],
 },
 analyst:{
  summary:'Resultado com atribuição e conciliação; separa operação, interesse e receita.',
  protocols:[protocol('Caderno de Experimentos','/admin/marketing#experimentos','Compare controle e variação pelo mesmo período; cliques de teste e comissões pendentes não são receita.')],
  sources:[
   source('receipts','Comissões conciliadas · últimos 30 dias','/admin/financeiro',12,'Só registros recebidos e com comprovante de origem. Sem totais de cliques, dados pessoais ou identificadores dos comprovantes.',async(db,now)=>{
    const r=await count(db,`SELECT COUNT(*) AS n,COALESCE(SUM(f.amount),0) AS amount
     FROM finance_entries f JOIN finance_commission_sources c ON c.entry_id=f.id
     WHERE f.kind='commission' AND f.status='received' AND f.cash_date BETWEEN ? AND ?`,
    today(new Date(now-29*DAY)),today(new Date(now)));
    return r.n>0?asFacts(r,[['Comissões conciliadas','n'],['Valor recebido','amount','centavos de BRL']]):[];
   }),
   source('measured_forecasts','Medições registradas nos radares','/admin/radares-agentes',12,'Quantidade de hipóteses avaliadas; não estima taxa causal de marketing.',async db=>asFacts(await count(db,
    "SELECT COUNT(*) AS n,SUM(status='met') AS met,SUM(status='not_met') AS missed,SUM(status='inconclusive') AS inconclusive FROM role_forecasts WHERE status<>'pending'"),
    [['Resultados registrados','n'],['Critério atingido','met'],['Critério não atingido','missed'],['Inconclusivos','inconclusive']])),
  ],
 },
 siteeditor:{
  summary:'Mudanças verificadas da vitrine, revisões e trilha de publicação.',
  protocols:[protocol('Separar ambiente e canal','/admin/publicacao','Uma versão na vitrine do Preview não prova publicação no Instagram nem autoriza mexer na produção.')],
  sources:[
   source('site_versions','Auditoria da vitrine · últimos 30 dias','/admin/publicacao',8,'Versões no ambiente Preview, não posts em redes.',async(db,now)=>{
    const r=await count(db,'SELECT COUNT(*) AS n,MAX(revision) AS latest,MAX(published_at) AS stamp FROM publication_audit WHERE published_at>=? AND published_at<=?',now-30*DAY,now);
    return r.n?asFacts(r,[['Versões registradas','n'],['Maior revisão na janela','latest']]):[];
   }),
   source('publication_history','Mudanças registradas no painel · últimos 7 dias','/admin/publicacao#historico-publicacao',12,'Só eventos registrados; observação inicial de uma versão antiga fica fora.',async(db,now)=>asFacts(await count(db,
    "SELECT COUNT(*) AS events,COUNT(DISTINCT proposal_id) AS pieces FROM publication_timeline_events WHERE event IN ('created','changed') AND observed_at>=? AND observed_at<=?",now-7*DAY,now),
    [['Eventos de criação ou mudança','events'],['Materiais distintos','pieces']])),
  ],
 },
 partnerhunter:{
  summary:'Plataformas, destinação de links e checagem de condições publicadas.',
  protocols:[protocol('Parcerias e validação comercial','/admin/parceiros','Status cadastrado, destino conferido e comissão recebida são verificações diferentes.')],
  sources:[
   source('platform_registry','Registro de plataformas','/admin/parceiros',12,'Estado anotado no painel; não afirma que o parceiro aprovou ou pagou.',async db=>(await rows(db,
    "SELECT kind,status,COUNT(*) AS n FROM affiliate_platforms WHERE updated_at>0 GROUP BY kind,status ORDER BY kind,status LIMIT 20"))
    .map(r=>v(text(r.kind,50)+' · '+text(r.status,45),r.n,'registros atualizados no painel'))),
   source('verified_destinations','Destinos conferidos · últimos 30 dias','/admin/marketing#links-afiliado',12,'Provas registradas. Links de afiliado e parâmetros privados não entram na base.',async(db,now)=>asFacts(await count(db,
    "SELECT COUNT(*) AS records,COUNT(DISTINCT listing) AS distincts FROM affiliate_release_links WHERE listing<>'' AND verified_at>=? AND verified_at<=?",now-30*DAY,now),
    [['Registros de conferência','records'],['Destinos distintos','distincts']])),
  ],
 },
 ceo:{
  summary:'Pareceres, evidências apuradas e hipóteses que precisam revisão.',
  protocols:[protocol('Governança do Conselho','/admin/sala','Parecer não substitui as regras de quórum e aprovação humana. Uma previsão nunca autoriza publicação nem gasto.')],
  sources:[
   source('decision_history','Pareceres executivos · últimos 30 dias','/admin/sala',12,'Veto ou apoio é decisão registrada, não sucesso comercial.',async(db,now)=>asFacts(await count(db,`SELECT COUNT(*) AS total,
    SUM(outcome='support') AS support,SUM(outcome='veto') AS veto FROM ai_executive_decisions WHERE decided_at>=? AND decided_at<=?`,now-30*DAY,now),
    [['Pareceres registrados','total'],['Apoios','support'],['Vetos','veto']])),
   source('result_quality','Resultados dos agentes por tipo de apuração','/admin/radares-agentes',12,'Não classifica competência. Cada agente tem métricas e bases diferentes.',async db=>(await rows(db,
    "SELECT agent_id,COUNT(*) AS n,SUM(status='inconclusive') AS missing FROM role_forecasts WHERE status IN ('met','not_met','inconclusive') GROUP BY agent_id ORDER BY agent_id LIMIT 10"))
    .flatMap(r=>[v(text(r.agent_id,32)+' · hipóteses analisadas',r.n),v(text(r.agent_id,32)+' · inconclusivas',r.missing)])),
  ],
 },
};
export const knowledgeIds=Object.keys(PROFILES);
export const profile=id=>typeof id==='string'&&Object.hasOwn(PROFILES,id)?PROFILES[id]:null;
export const publicProfile=id=>profile(id)&&({summary:profile(id).summary,protocols:profile(id).protocols,
 sources:profile(id).sources.map(({read:_read,...rest})=>rest)});
