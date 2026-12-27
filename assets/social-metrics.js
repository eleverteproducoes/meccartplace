import {networks,definitions,consoleUrls} from './social-metric-model.js';
const $=id=>document.getElementById(id);
const number=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const date=s=>s?s.split('-').reverse().join('/'):'—';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
const root=$('metrics-cards');
if(root){
 let snapshots=[],connections=[],busy=false;
 const fields=$('metrics-fields'),form=$('metrics-form'),filter=$('metrics-network-filter');
 const day=today();
 for(const [key,network] of Object.entries(networks)){
  const option=el('option',network.name);option.value=key;$('metrics-network').append(option);filter.append(option.cloneNode(true));
 }
 $('metrics-start').value=day;$('metrics-end').value=day;$('metrics-captured').value=day;
 for(const [key,[label,type]] of Object.entries(definitions)){
  const wrap=el('label',label),input=el('input');
  input.type='number';input.min=type==='signedCount'?'-1000000000':'0';input.step=['count','signedCount'].includes(type)?'1':'0.01';input.max=type==='percentage'?(key==='retained'?'1000':'100'):'1000000000';input.id='metric-input-'+key;input.className='form-control';input.placeholder='Não informado';wrap.append(input);fields.append(wrap);
 }
 function setStatus(text,tone=''){const node=$('metrics-status');node.textContent=text;node.dataset.tone=tone;}
 function card(network){
  const info=networks[network],reports=snapshots.filter(x=>x.network===network),latest=reports[0];
  const section=el('article',undefined,'metric-network-card');section.dataset.network=network;
  const head=el('div',undefined,'metric-network-head');const name=el('div');name.append(el('h3',info.name),el('p',info.profile,'hint'));head.append(name);
  const oauth=connections.find(c=>c.id===network);
  const badge=el('span',latest?'Relatório registrado':oauth?.hasToken?'Token cadastrado':'Sem relatório','metric-badge');head.append(badge);section.append(head);
  section.append(el('p',latest?date(latest.start)+' a '+date(latest.end)+' · Conferido em '+date(latest.captured):'Sem dados oficiais registrados.','metric-period'));
  const grid=el('dl',undefined,'metric-data-grid');
  const relevant={facebook:['views','uniqueViewers','interactions','clicks','profileVisits','conversations','followersNet','followers','watchHours'],instagram:['views','reach','interactions','clicks','profileVisits','messages','followers','followersNet'],youtube:['views','engagedViews','uniqueViewers','retained','continued','followersNet','watchHours','followers'],tiktok:['views','reach','interactions','clicks','followers','retained','watchHours'],whatsapp:['views','reach','clicks','messages','conversations','followers']}[network];
  const keys=Object.keys(definitions).filter(k=>relevant.includes(k)||Object.hasOwn(latest?.metrics||{},k));
  for(const key of keys){
   const [label,type]=definitions[key];
   const value=latest?.metrics?.[key],pair=el('div');pair.append(el('dt',label),el('dd',typeof value==='number'?number.format(value)+(type==='percentage'?'%':''):'—',typeof value==='number'?'metric-value':'metric-missing'));grid.append(pair);
  }
  section.append(grid);
  if(latest)section.append(el('p','Fonte: '+latest.source+' · registro do relatório oficial.','hint'));
  const actions=el('div',undefined,'actions');
  const link=el('a','Abrir relatório oficial','btn btn-outline-secondary');link.href=consoleUrls[network];link.target='_blank';link.rel='noopener noreferrer';actions.append(link);
  const jump=el('button','Registrar dados','btn btn-outline-primary');jump.type='button';jump.onclick=()=>{$('metrics-network').value=network;$('metrics-entry').open=true;form.scrollIntoView({behavior:'smooth',block:'start'});$('metrics-start').focus()};actions.append(jump);section.append(actions);
  if(reports.length>1){
   const details=el('details');details.append(el('summary','Histórico ('+reports.length+')'));
   const list=el('ul',undefined,'metric-history');
   for(const row of reports.slice(0,15)){
    const li=el('li',date(row.start)+' a '+date(row.end)+' · '+date(row.captured));
    const data=el('p',Object.entries(row.metrics).map(([k,v])=>definitions[k][0]+': '+number.format(v)+(definitions[k][1]==='percentage'?'%':'')).join(' · '),'hint');li.append(data);list.append(li);
   }
   details.append(list);section.append(details);
  }
  return section;
 }
 function render(){const keys=filter.value?[filter.value]:Object.keys(networks);root.replaceChildren(...keys.map(card));}
 async function load(message){
  try{const res=await fetch('/admin/social-metrics-data',{cache:'no-store'});const result=await res.json();if(!res.ok)throw Error(result.error||'Consulta indisponível');snapshots=result.snapshots||[];connections=result.connections||[];render();setStatus(message||'Relatórios conferidos por período. Traço (—) significa que não há informação; 0 é um valor confirmado.','ok');}
  catch(e){setStatus('Não foi possível carregar os relatórios. Tente novamente.','error');}
 }
 filter.addEventListener('change',render);$('metrics-refresh').onclick=()=>load();
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;
  const metrics={};for(const key of Object.keys(definitions)){const value=$('metric-input-'+key).value;if(value!=='')metrics[key]=Number(value);}
  if(!Object.keys(metrics).length){setStatus('Informe pelo menos uma métrica conferida na plataforma.','error');return;}
  const row={network:$('metrics-network').value,start:$('metrics-start').value,end:$('metrics-end').value,captured:$('metrics-captured').value,metrics};
  busy=true;$('metrics-save').disabled=true;
  try{const res=await fetch('/admin/social-metrics-data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'import',rows:[row]})});const result=await res.json();if(!res.ok)throw Error(result.error||'Erro ao registrar');for(const key of Object.keys(definitions))$('metric-input-'+key).value='';await load(result.inserted?'Relatório registrado.':'Este relatório já está no histórico.');}
  catch(e){setStatus(e.message,'error');}finally{busy=false;$('metrics-save').disabled=false;}
 });
 render();load();
}
