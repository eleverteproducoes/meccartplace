import {decisionArea,decisionNames,agentNames} from './decision-model.js';
import {reviewEvidence} from './routine-evidence.js';
export const approvalCategories={all:'Todas',product:'Produtos',price:'Preços',creative:'Criativos',social:'Redes',site:'Site e SEO',operation:'Conselho e operação'};
export const approvalPriorities={urgent:'Urgente',today:'Hoje',blocked:'Pré-conferência',later:'Pode esperar'};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const str=(v,max=220)=>typeof v==='string'?v.trim().slice(0,max):'';
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const ts=x=>typeof x==='number'&&Number.isFinite(x)?x:typeof x==='string'?Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(x)?x.replace(' ','T')+'Z':x):NaN;
const price=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000?money.format(n/100):'Não confirmado';
const fact=(label,value)=>({label,value:str(value)||'Não informado'});
const validHttps=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}};
const sourceLabels={official:'Monitor oficial',live:'Fonte oficial do anúncio',manual:'Conferência manual',mercadolivre:'Mercado Livre',magalu:'Magalu',facebook:'Meta',shopee:'Shopee',vitrine:'Vitrine','browser-manual':'Conferência manual no navegador','win-collector':'Coletor Windows (win-collector)','erp-orchestrator':'Worker (erp-orchestrator)','erp-manual':'Conferência manual (erp-manual)'};
const sourceName=x=>Object.hasOwn(sourceLabels,x)?sourceLabels[x]:str(x);
const href=(view,anchor,query={})=>'/admin/aprovacoes?'+new URLSearchParams({...(view?{aba:view}:{}),...query}).toString()+'#'+anchor;
const safe=(x)=>Array.isArray(x)?x:[];
const pending=x=>['awaiting_review','approved'].includes(x?.status);
const statusOf=(ok,disabled=false)=>disabled?'disabled':ok?'loaded':'unavailable';
const record=(source,x)=>({source,...x});
const decisionCategory=item=>{const a=decisionArea(item);return a==='marketing'?'creative':Object.hasOwn(approvalCategories,a)?a:'operation'};
function proposal(item,held){
 const blocked=held||item.liveEvidence?.ready===false||item.actionable!==true;
 const proof=item.liveEvidence,check=proof?.ready===true&&proof.checks?.length===1?proof.checks[0]:null;
 const p=item.preview?.product,evidence=reviewEvidence(item);
 const facts=[];
 if(p?.price||proof){
  facts.push(fact('Preço conferido',check?(check.price||price(check.amount)):proof?.ready===true&&proof.checks?.length>1?'Várias ofertas; confira a revisão':!blocked?str(p?.price?.label)||'Não confirmado':'Não confirmado'));
  facts.push(fact('Origem do preço',evidence.origin),fact('Confiança da loja',evidence.trust));
 }
 const changes=safe(item.preview?.changes).slice(0,6).map(c=>({label:str(c.label)||'Alteração',
   before:Array.isArray(c.before)?c.before.length+' imagem(ns)':str(c.before,180)||'Não informado',
   after:Array.isArray(c.after)?c.after.length+' imagem(ns)':str(c.after,180)||'Não informado'}));
 const priority=blocked?'blocked':'today';
 return record('reviews',{id:item.id,key:'proposal:'+item.id,group:str(item.versionGroup)||item.id,category:decisionCategory(item),priority,
  title:str(item.title)||str(p?.title)||'Proposta sem título',kind:decisionNames[item.kind]||'Proposta',
  subtitle:str(p?.title)||(agentNames[item.author_id]||str(item.author_id)),status:blocked?'Aguardando conferência':'Aguardando revisão',
  tone:blocked?'blocked':'pending',when:ts(item.created_at),checked:check?ts(check.checkedAt):Number.isFinite(ts(p?.price?.checkedAt))?ts(p.price.checkedAt):null,
  reason:blocked?str(proof?.reason)||'A ação ainda não está liberada. Confira a revisão original.':str(item.preview?.result?.label)||'Confira as alterações na proposta.',
  facts,changes,href:href('', 'propostas',{id:item.id,...(held||proof?.ready===false?{view:'precheck'}:{view:'pending'})}),cta:'Abrir revisão'});
}
export function buildApprovalOverview(input={},now=Date.now()){
 const {reviews,erp,ceo,council,packages}=input;
 const sources={
  reviews:{label:'Propostas e ocorrências',state:statusOf(Array.isArray(reviews?.items)&&Array.isArray(reviews?.held)&&Array.isArray(reviews?.alerts)),limit:'Até 100 versões representativas'},
  erp:{label:'ERP',state:statusOf(Array.isArray(erp?.decisions)&&Array.isArray(erp?.products)),limit:'Últimos 30 registros'},
  ceo:{label:'CEO',state:statusOf(Array.isArray(ceo?.proposals)),limit:'Propostas recentes'},
  council:{label:'Conselho',state:statusOf(Array.isArray(council?.items)),limit:'Orientações por produto'},
  packages:{label:'Pacotes',state:statusOf(packages?.enabled===true&&Array.isArray(packages?.items),packages?.enabled===false),limit:'Até 60 registros'},
 };
 const rows=[],seenIds=new Set(),seenFingerprints=new Set();
 for(const [items,held] of [[safe(reviews?.held),true],[safe(reviews?.items),false]])for(const x of items){
  if(!pending(x)||!validId(x.id)||seenIds.has(x.id)||(x.reviewFingerprint&&seenFingerprints.has(x.reviewFingerprint)))continue;
  seenIds.add(x.id);if(x.reviewFingerprint)seenFingerprints.add(x.reviewFingerprint);
  rows.push(proposal(x,held));
 }
 const agentIds=new Set();
 for(const x of safe(reviews?.alerts)){
  if(!validId(x.id)||agentIds.has(x.id)||!['error','blocked'].includes(x.status))continue;
  agentIds.add(x.id);rows.push(record('reviews',{key:'alert:'+x.id,category:'operation',priority:'urgent',title:str(x.name)||agentNames[x.id]||'Agente',kind:'Ocorrência',status:x.status==='error'?'Falha na execução':'Execução bloqueada',tone:'blocked',reason:'Confira a ocorrência antes de liberar tarefas dependentes.',facts:[],changes:[],href:href('','ocorrencias',{view:'pending'}),cta:'Ver ocorrência'}));
 }
 const products=new Map(safe(erp?.products).map(x=>[x.id,x]));
 const erpIds=new Set();
 for(const x of safe(erp?.decisions)){
  if(!validId(x.id)||erpIds.has(x.id)||x.outcome_status!=='pending')continue;
  erpIds.add(x.id);const isPrice=x.department==='pricing';
  let evidence={};try{evidence=JSON.parse(x.decision_json)||{}}catch{}
  const product=products.get(x.reference_id),stamp=ts(x.created_at),hours=Number(erp?.policies?.find(p=>p.policy_key==='price_max_age_hours')?.policy_value),serverNow=Number.isFinite(erp?.serverTime)?erp.serverTime:now;
  const evidenceNeedsReview=isPrice&&(x.priceReview?x.priceReview.eligible!==true:(!product?.link||x.input_summary!==product.link||!Number.isSafeInteger(evidence.amount)||evidence.amount<=0||evidence.amount>100000000||!evidence.source||!Number.isFinite(stamp)||stamp>serverNow||!Number.isInteger(hours)||hours<1||hours>24||serverNow-stamp>=hours*3600000));
  const facts=isPrice?[fact('Valor submetido à revisão',price(evidence.amount)),fact('Origem do preço',[sourceName(evidence.collector),sourceName(evidence.source)].filter(Boolean).join(' · ')),fact('Confiança da loja',[str(evidence.trustLabel),str(evidence.storeName)].filter(Boolean).join(' · ')||'Não confirmada')]:[];
  rows.push(record('erp',{key:'erp:'+x.id,category:isPrice?'price':'social',priority:evidenceNeedsReview?'blocked':'today',title:str(products.get(x.reference_id)?.name)||str(x.reference_id)||'Decisão do ERP',
    kind:isPrice?'Cotação no ERP':'Decisão ERP',status:evidenceNeedsReview?'Conferência necessária':'Pendente no ERP',tone:evidenceNeedsReview?'blocked':'pending',when:stamp,
    reason:evidenceNeedsReview?(x.priceReview?.reason||'Vínculo, valor, fonte ou data requerem conferência. Esta classificação é visual; consulte a decisão original no ERP.'):'Registro recente; confira a evidência e a elegibilidade no ERP antes de decidir.',facts,changes:[],href:href('erp','erp-decisions-tab',{decisao:x.id}),cta:'Abrir decisão ERP'}));
 }
 for(const x of safe(ceo?.proposals)){
  if(x?.status!=='executive_review'||!validId(x.id)||seenIds.has(x.id))continue;
  seenIds.add(x.id);
  rows.push(record('ceo',{key:'ceo:'+x.id,category:'operation',priority:'today',title:str(x.title)||'Pendência do CEO',kind:'Deliberação executiva',status:'Aguardando CEO',tone:'waiting',when:ts(x.created_at),reason:'Consulta do Conselho. Não é uma autorização de publicação.',facts:[],changes:[],href:href('conselho','ceo-pendencias',{proposta:x.id}),cta:'Ver pendência do CEO'}));
 }
 const guidanceIds=new Set();
 for(const x of safe(council?.items)){
  if(!validId(x.productId)||guidanceIds.has(x.productId))continue;guidanceIds.add(x.productId);
  const guidance=safe(x.actions).filter(a=>['review','hold'].includes(a.status));
  if(!guidance.length)continue;
  const hold=guidance.filter(a=>a.status==='hold'),review=guidance.filter(a=>a.status==='review');
  const labels={educational:'Conteúdo educativo',price_claim:'Alegação de preço',paid:'Anúncio pago'};
  rows.push(record('council',{key:'council:'+x.productId,category:'operation',priority:'later',title:str(x.productName)||'Produto',kind:'Orientação do Conselho',
    status:hold.length?'Orientação com bloqueio':'Orientação',tone:hold.length?'blocked':'waiting',when:ts(council.checkedAt),
    reason:hold.length+' bloqueio(s) · '+review.length+' orientação(ões) para conferir. Não constitui proposta aprovada.',
    facts:guidance.map(a=>fact((labels[a.kind]||'Orientação')+' · '+(a.status==='hold'?'Segurar':'Revisar'),str(a.reason))),changes:[],
    href:href('conselho','fila-de-decisoes',{produto:x.productId}),cta:'Ver orientação'}));
 }
 const packageIds=new Set();
 if(packages?.enabled===true)for(const x of safe(packages.items)){
  if(x?.status!=='pending_review'||!validId(x.id)||packageIds.has(x.id))continue;
  const expires=ts(x.expiresAt);if(Number.isFinite(expires)&&expires<=now)continue;
  packageIds.add(x.id);
  const ready=x.releaseReady===true&&x.mediaReady===true&&!x.blockedReason&&Number.isFinite(expires)&&validHttps(x.affiliateUrl)&&Number.isSafeInteger(x.version)&&x.version>0;
  rows.push(record('packages',{key:'package:'+x.id,category:'creative',priority:ready?'today':'blocked',title:str(x.title)||'Pacote de campanha',
    kind:'Pacote de campanha',status:ready?'Aguardando revisão':'Aguardando conferência',tone:ready?'pending':'blocked',when:ts(x.createdAt),checked:ts(x.price?.checkedAt),
    facts:[fact('Preço registrado',price(x.price?.amount)),fact('Origem do preço',sourceName(x.price?.source)),fact('Confiança da loja',str(x.trust?.label)||'Não confirmada')],
    reason:str(x.blockedReason)||(!ready?'Confira mídia, validade e oferta no pacote.':'Confira as peças antes de decidir.'),changes:[],
    href:href('pacotes','pacotes-campanha',{pacote:x.id}),cta:'Abrir pacote'}));
 }
 for(const [key,s] of Object.entries(sources))s.count=rows.filter(x=>x.source===key).length;
 const order=Object.keys(approvalPriorities);
 rows.sort((a,b)=>order.indexOf(a.priority)-order.indexOf(b.priority)||(Number.isFinite(a.when)?a.when:Infinity)-(Number.isFinite(b.when)?b.when:Infinity)||a.key.localeCompare(b.key));
 return {rows,sources,partial:Object.values(sources).some(s=>s.state==='unavailable')};
}
export const normalText=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
export function filterApprovalRows(rows,category='all',term=''){
 const q=normalText(term);
 return rows.filter(x=>(category==='all'||x.category===category)&&normalText([x.title,x.kind,x.subtitle,x.status,x.reason].join(' ')).includes(q));
}
