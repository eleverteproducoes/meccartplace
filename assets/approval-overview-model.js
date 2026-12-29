import {publishedImagePath} from './published-catalog.js';
import {catalogChangeKinds,decisionArea,decisionNames,agentNames} from './decision-model.js';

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
 const p=item.preview?.product,evidence={origin:check?'Fonte oficial':sourceName(p?.price?.source),trust:str(p?.price?.trustLabel)};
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
  facts,changes,href:'/admin/revisoes?'+new URLSearchParams({id:item.id})+'#propostas',cta:'Abrir revisão'});
}
export function buildApprovalOverview(input={},now=Date.now(),{preview=false}={}){
 if(preview)return buildDecisionCenter(input,now);
 const {reviews,erp,ceo}=input;
 const sources={
  reviews:{label:'Propostas e ocorrências',state:statusOf(Array.isArray(reviews?.items)&&Array.isArray(reviews?.alerts)),limit:'Até 100 versões representativas'},
  erp:{label:'ERP',state:statusOf(Array.isArray(erp?.decisions)&&Array.isArray(erp?.products)),limit:'Últimos 30 registros'},
  ceo:{label:'CEO',state:statusOf(Array.isArray(ceo?.proposals)),limit:'Propostas recentes'},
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
  agentIds.add(x.id);rows.push(record('reviews',{key:'alert:'+x.id,category:'operation',priority:'urgent',title:str(x.name)||agentNames[x.id]||'Agente',kind:'Ocorrência',status:x.status==='error'?'Falha na execução':'Execução bloqueada',tone:'blocked',reason:'Confira a ocorrência antes de liberar tarefas dependentes.',facts:[],changes:[],href:'/admin/revisoes#ocorrencias',cta:'Ver ocorrência'}));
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
  rows.push(record('ceo',{key:'ceo:'+x.id,category:'operation',priority:'today',title:str(x.title)||'Pendência do CEO',kind:'Deliberação executiva',status:'Aguardando CEO',tone:'waiting',when:ts(x.created_at),reason:'Consulta do Conselho. Não é uma autorização de publicação.',facts:[],changes:[],href:'/admin/sala?'+new URLSearchParams({proposta:x.id})+'#ceo-pendencias',cta:'Ver pendência do CEO'}));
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

// The Preview overview is evidence-only: all decisions remain in the existing
// server-authorized detail screens, and missing evidence never implies clearance.
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:null;
const stamp=x=>Number.isFinite(ts(x))?ts(x):null;
const imagePaths=values=>safe(values).filter(x=>typeof x==='string'&&(publishedImagePath(x)||/^\/media\/[a-f0-9]{64}\.webp$/.test(x))).slice(0,6);
const identity=(source,id,version,fingerprint)=>({source,id,version:Number.isSafeInteger(version)?version:null,fingerprint:hash(fingerprint)});
function changesOf(x){
 return safe(x.preview?.changes).slice(0,6).map(c=>c.type==='images'?{
  label:str(c.label)||'Imagem',type:'images',before:safe(c.before).length+' imagem(ns) registradas',after:safe(c.after).length+' imagem(ns) propostas',
  beforeImages:imagePaths(c.before),afterImages:imagePaths(c.after)
 }:{label:str(c.label)||'Alteração',before:c.before==null?'Não informado':str(c.before,600)||'Não informado',after:c.after==null?'Não informado':str(c.after,600)||'Não informado'});
}
function buildDecisionCenter(input,now){
 const {reviews,erp,ceo,sourceMeta}=input;
 const scopeQuery=input.visibility==='outside'||input.visibility==='all'?{vitrine:input.visibility}:{};
 const sources={};
 for(const [key,label] of Object.entries({reviews:'Propostas e ocorrências',erp:'ERP',ceo:'CEO'})){
  const m=sourceMeta?.[key],state=['loaded','partial','unavailable'].includes(m?.state)?m.state:'unavailable';
  sources[key]={label,state,limit:str(m?.limit)||'Fonte de leitura não confirmada',reason:str(m?.reason),count:null};
 }
 const rows=[],ids=new Set(),versions=new Set();
 const partial=key=>{if(sources[key].state!=='unavailable')sources[key].state='partial';};
 for(const x of safe(reviews?.items)){
  if(!pending(x)||!validId(x.id))continue;
  const fingerprint=hash(x.reviewFingerprint),version=x.preview?.revision;
  if(ids.has(x.id)||fingerprint&&versions.has(fingerprint))continue;
  ids.add(x.id);if(fingerprint)versions.add(fingerprint);else partial('reviews');
  const dependent=x.centralPriceDependent===true||['campaign_draft','social_creative'].includes(x.kind);
  const catalog=catalogChangeKinds.includes(x.kind),p=x.preview?.product;
  const alerts=safe(x.preview?.alerts),category=decisionCategory(x);
  const blocked=!fingerprint||category==='price'||x.actionable!==true||(catalog&&(!Number.isSafeInteger(version)||x.ceoSupported!==true||alerts.length>0))||
   (dependent&&(x.centralPriceAvailable!==true||x.centralPriceExact!==true));
  const evidence=dependent&&p?.price?{checkedAt:stamp(p.price.checkedAt),expiresAt:stamp(p.price.checkedAt)==null?null:stamp(p.price.checkedAt)+(p.price.source==='official'?3600000:86400000),source:sourceName(p.price.source),link:validHttps(p.listing)?p.listing:null,listingId:null}:null;
  const facts=dependent?[fact('Preço relacionado',p?.price?.label||'Não confirmado')]:[];
  const reason=!fingerprint?'Identidade da versão indisponível.':catalog&&alerts.length?str(alerts[0]):catalog&&x.ceoSupported!==true?'Decisão favorável do Conselho não confirmada.':
   dependent&&x.centralPriceAvailable!==true?'Fonte de conferência indisponível.':dependent&&x.centralPriceExact!==true?'A revisão de oferta e vínculo ainda precisa ser concluída.':
   blocked?'Condições da proposta ainda não confirmadas.':'Abra a revisão exata; esta visão não autoriza aplicação nem publicação.';
  rows.push(record('reviews',{id:x.id,key:'proposal:'+x.id,group:str(x.versionGroup)||x.id,category,priority:blocked?'blocked':'today',title:str(x.title)||'Proposta sem título',kind:decisionNames[x.kind]||'Proposta',subtitle:str(p?.title)||agentNames[x.author_id]||'',status:blocked?'Aguardando conferência':'Aguardando revisão',tone:blocked?'blocked':'pending',when:stamp(x.created_at),checked:evidence?.checkedAt??null,reason,facts,changes:changesOf(x),identity:identity('reviews',x.id,version,fingerprint),evidence,href:'/admin/revisoes?'+new URLSearchParams({id:x.id,exata:'1',...scopeQuery,...(fingerprint?{versao:fingerprint}:{})})+'#propostas',cta:'Abrir revisão exata'}));
 }
 const agents=new Set();
 for(const x of safe(reviews?.alerts)){
  if(!validId(x.id)||agents.has(x.id)||!['error','blocked'].includes(x.status))continue;
  agents.add(x.id);rows.push(record('reviews',{key:'alert:'+x.id,category:'operation',priority:'urgent',title:str(x.name)||agentNames[x.id]||'Agente',kind:'Ocorrência',status:x.status==='error'?'Falha na execução':'Execução bloqueada',tone:'blocked',when:stamp(x.last_run),reason:'Abra o agente para consultar o ocorrido; não é um registro individual de incidente.',facts:[],changes:[],identity:identity('agent',x.id,null,null),evidence:null,href:'/admin/equipe?'+new URLSearchParams({agent:x.id})+'#especialistas',cta:'Ver agente'}));
 }
 const products=new Map(safe(erp?.products).map(p=>[p.id,p])),decisionIds=new Set();
 for(const x of safe(erp?.decisions)){
  if(!validId(x.id)||decisionIds.has(x.id)||x.outcome_status!=='pending')continue;
  decisionIds.add(x.id);
  const p=products.get(x.reference_id),isPrice=x.department==='pricing',r=x.priceReview;
  let q={};try{q=JSON.parse(x.decision_json)||{}}catch{}
  const fingerprint=hash(isPrice?r?.fingerprint:x.salesReview?.fingerprint),checked=stamp(r?.checkedAt),expires=stamp(r?.expiresAt);
  const ready=isPrice&&r?.eligible===true&&fingerprint&&checked!==null&&expires!==null&&expires>now;
  if((isPrice||x.department==='sales_meta')&&!fingerprint)partial('erp');
  const blocked=isPrice?!ready:x.department!=='sales_meta'||!fingerprint;
  const evidence=isPrice&&r?{checkedAt:checked,expiresAt:expires,source:sourceName(r.source)||null,link:validHttps(r.link)?r.link:null,listingId:ready&&typeof q.listingId==='string'?str(q.listingId):null}:null;
  const facts=isPrice?[fact('Valor submetido à revisão',price(q.amount)),fact('Condição informada',q.condition==='pix'?'Pix condicional':q.condition==='regular'?'Regular':'Não informada')]:[];
  rows.push(record('erp',{id:x.id,key:'erp:'+x.id,category:isPrice?'price':'operation',priority:blocked?'blocked':'today',title:str(p?.name)||str(x.reference_id)||'Decisão do ERP',kind:isPrice?'Cotação no ERP':'Decisão ERP',status:blocked?'Conferência necessária':'Pendente no ERP',tone:blocked?'blocked':'pending',when:stamp(x.created_at),checked,reason:blocked?(str(r?.reason)||'Evidência ou identidade não confirmada; confira a decisão original.'):isPrice?'Consulte a decisão exata e confira o recibo antes da aprovação.':'Consulte a versão exata. A revisão não publica nas redes.',facts,changes:[],identity:identity('erp',x.id,isPrice?erp.siteRevision:null,fingerprint),evidence,href:href('erp','erp-decisions-tab',{decisao:x.id,...scopeQuery,...(fingerprint?{versao:fingerprint}:{})}),cta:'Abrir decisão ERP'}));
 }
 for(const x of safe(ceo?.proposals)){
  if(x.status!=='executive_review'||!validId(x.id))continue;
  if(ids.has(x.id)){partial('ceo');continue}
  ids.add(x.id);rows.push(record('ceo',{key:'ceo:'+x.id,category:'operation',priority:'today',title:str(x.title)||'Deliberação do Conselho',kind:'Deliberação executiva',status:'Aguardando CEO',tone:'waiting',when:stamp(x.created_at),reason:'Consulta do Conselho. Não é autorização de publicação.',facts:[],changes:[],identity:identity('ceo',x.id,null,null),evidence:null,href:'/admin/sala?'+new URLSearchParams({proposta:x.id})+'#deliberacoes',cta:'Ver deliberação'}));
 }
 for(const [key,s] of Object.entries(sources))s.count=s.state==='unavailable'?null:rows.filter(x=>x.source===key).length;
 const order=Object.keys(approvalPriorities);
 rows.sort((a,b)=>order.indexOf(a.priority)-order.indexOf(b.priority)||(a.when??Infinity)-(b.when??Infinity)||a.key.localeCompare(b.key));
 return {rows,sources,partial:Object.values(sources).some(s=>s.state!=='loaded')};
}
