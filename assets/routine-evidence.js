// Presentation-only helpers: badges must not borrow evidence from another price or seller.
import { PANEL_PREVIEW } from './panel-navigation-model.js';
export const routinePreview=()=>location.origin===PANEL_PREVIEW;
const sources={win:'Coletor Windows (win-collector)','win-collector':'Coletor Windows (win-collector)',
 'erp-orchestrator':'Coleta ERP · Worker','erp-manual':'Conferência manual no ERP',manual:'Conferência manual',
 live:'Consulta oficial do anúncio',official:'Monitor de ofertas da vitrine',vitrine:'Preço da vitrine',
 mercadolivre:'Registro do Mercado Livre',magalu:'Registro da Magalu',shopee:'Registro da Shopee',facebook:'Registro do Facebook / Meta'};
export const textValue=(value,max=125)=>typeof value==='string'?value.trim().slice(0,max):'';
export const sourceText=value=>textValue(value)?(Object.hasOwn(sources,value)?sources[value]:textValue(value)):'';
const join=(...items)=>items.map(item=>textValue(item)).filter(Boolean).join(' · ');
const collectors=new Set(['win-collector','erp-orchestrator','erp-manual']);
const parse=value=>{try{return JSON.parse(value||'null')}catch{return null}};
let erpEvidence,erpLoaded=0,erpInFlight=false;
export function registeredEvidence({refresh=false}={}){
 if(!erpEvidence||(!erpInFlight&&(refresh||Date.now()-erpLoaded>60000))){
  erpInFlight=true;
  erpEvidence=fetch('/admin/erp-data',{cache:'no-store',signal:AbortSignal.timeout(5000)})
  .then(r=>r.ok?r.json():null).then(data=>(Array.isArray(data?.decisions)?data.decisions:[])
   .filter(row=>row?.department==='pricing'&&row.outcome_status==='approved')
   .map(row=>({...row,details:parse(row.decision_json)})).filter(row=>row.details)).catch(()=>[])
   .finally(()=>{erpInFlight=false;erpLoaded=Date.now();});
 }
 return erpEvidence;
}
export function matchedErp(rows,{id,link,amount,source,checkedAt,observation}){
 // The ID is definitive when present. The alternate join requires a unique UTC second, exact URL, product, source and amount.
 const second=Number.isSafeInteger(checkedAt)&&checkedAt>0&&checkedAt<=Date.now()+60000?new Date(checkedAt).toISOString().slice(0,19):'';
 const matches=rows.filter(row=>row.reference_id===id&&row.input_summary===link&&row.details?.amount===amount&&
  row.details.source===source&&(observation?row.id===observation&&row.details.observation===observation:
  second&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(row.created_at||'')&&row.created_at.replace(' ','T')===second));
 return matches.length===1?matches[0].details:null;
}
export function offerEvidence(health,{amount,link,source,official},rows=[]){
 const explicit=health?.amount===amount&&health?.link===link?health:null;
 const records=Array.isArray(health?.comparison?.sources)?health.comparison.sources:[];
 const matching=records.filter(r=>r?.amount===amount&&r.source===source&&
  r.referenceUrl===link&&r.checkedAt===explicit?.checkedAt);
 const observed=matching.length===1?matching[0]:null;
 const decision=source!=='official'&&explicit&&observed?matchedErp(rows,{id:health.id,link,amount,source,checkedAt:explicit.checkedAt}):null;
 // A free-form price note alone is not evidence of which collector submitted the quote.
 const erp=decision&&observed.note===decision.collector&&collectors.has(decision.collector)?decision:null;
 const collector=erp?.collector;
 const trust=explicit?.trustLabel||erp?.trustLabel;
 return {trust:trust?join(trust,explicit?.storeName||erp?.storeName):'',
  origin:amount>0?(collector?join(sourceText(collector),sourceText(source)):sourceText(official?'official':source)):'',checkedAt:explicit?.checkedAt};
}
export function reviewEvidence(item){
 const proof=item.liveEvidence,checks=Array.isArray(proof?.checks)?proof.checks:[];
 const check=checks.length===1?checks[0]:null, price=item.preview?.product?.price;
 return {trust:check?.seller?'Vendedor conferido na fonte oficial':textValue(price?.trustLabel),
  origin:check?'Consulta oficial do anúncio':checks.length>1?'Consultas oficiais dos anúncios':sourceText(price?.source)};
}
export function publicationEvidence(row){
 // The current publication endpoint does not provide seller rating. Its specific ready reason can confirm price provenance.
 const official=row.state==='ready'&&typeof row.reason==='string'&&row.reason.startsWith('Preço coincide com a cotação oficial atual.');
 return {trust:textValue(row.trustLabel),origin:sourceText(row.priceSource)||(official?'Cotação oficial atual':'')};
}
export function evidencePanel({trust,origin}={},options={}){
 const panel=document.createElement('dl');
 panel.className='routine-evidence'+(options.mobileOnly?' routine-mobile-only':'');
 for(const [key,caption,value,fallback] of [
  ['trust','Confiança da loja',trust,'Não confirmada'],
  ['origin','Origem do preço',origin,'Não informada'],
 ]){
  const part=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
  part.dataset.evidence=key;dd.dataset.state=value?'known':'unknown';
  dt.textContent=caption;dd.textContent=value||fallback;
  part.append(dt,dd);panel.append(part);
 }
 return panel;
}
