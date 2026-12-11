import {channels,mediums,campaignStates,campaignLink,csvCell} from './marketing-model.js';
import {today} from './finance-model.js';
(() => {
 const $=id=>document.getElementById(id),n=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
 const num=v=>v.toLocaleString('pt-BR'),date=v=>v.split('-').reverse().join('/');
 let data=null,busy=false,editing=null,newCampaignId=null;
 const button=(text,fn)=>{const b=n('button','btn btn-outline-secondary',text);b.type='button';b.onclick=fn;return b};
 const period=$('marketing-period');$('marketing-month').value=today().slice(0,7);
 async function load(payload){
  if(busy)return false;busy=true;$('marketing-save').disabled=true;$('marketing-cancel').disabled=true;$('marketing-refresh').disabled=true;period.disabled=true;
  try{const r=await fetch('/admin/marketing-data?days='+period.value,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'}:{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Falha');data=d;render();$('marketing-message').textContent=payload?'Campanha salva.':'Dados atualizados.';$('marketing-new').disabled=$('marketing-export').disabled=false;return true}
  catch(e){$(payload?'marketing-error':'marketing-message').textContent=e.message;return false}finally{busy=false;$('marketing-save').disabled=$('marketing-cancel').disabled=$('marketing-refresh').disabled=period.disabled=false}
 }
 async function copy(text){try{await navigator.clipboard.writeText(text);$('marketing-message').textContent='Copiado para a área de transferência.'}catch{$('marketing-message').textContent='Não foi possível copiar. Selecione o texto do link ou da legenda.'}}
 function stat(label,value){const e=n('section','card');e.append(n('h2','',label),n('strong','',value));return e}
 function render(){
  $('marketing-metrics').replaceChildren(stat('Campanhas ativas',num(data.items.filter(c=>c.status==='active').length)),stat('Visualizações atribuídas',num(data.views)),stat('Cliques em ofertas',num(data.clicks)),stat('Cliques por 100 visualizações',data.views?(data.clicks/data.views*100).toFixed(1).replace('.',','):'—'));
  campaigns();calendar();
  const channel=$('marketing-channels');channel.replaceChildren();const max=Math.max(1,...Object.values(data.channels).map(x=>x.clicks));
  for(const [k,v] of Object.entries(data.channels).sort((a,b)=>b[1].clicks-a[1].clicks))bar(channel,channels[k]||k,num(v.views)+' visualizações · '+num(v.clicks)+' cliques',v.clicks,max);
  if(!Object.keys(data.channels).length)channel.append(n('p','hint','Nenhuma campanha cadastrada.'));
  const ranking=$('marketing-ranking');ranking.replaceChildren();const top=Math.max(1,...data.ranking.map(x=>x.clicks));
  for(const r of data.ranking)bar(ranking,r.name,num(r.clicks)+' cliques',r.clicks,top);
  if(!data.ranking.length)ranking.append(n('p','hint','Nenhum clique atribuído no período.'));
 }
 function bar(root,label,value,amount,max){const row=n('div','marketing-bar'),p=n('progress');p.max=max;p.value=amount;p.setAttribute('aria-label',label);row.append(n('strong','',label),n('small','',value),p);root.append(row)}
 function campaigns(){if(!data)return;const root=$('marketing-campaigns'),q=$('marketing-search').value.trim().toLowerCase(),filter=$('marketing-filter').value;root.replaceChildren();
 for(const c of data.items.filter(c=>c.name.toLowerCase().includes(q)&&(filter==='all'||filter===c.status))){
  const card=n('article','marketing-campaign'),head=n('div','marketing-campaign-head');head.append(n('strong','',c.name),n('span','marketing-tag',campaignStates[c.status]));
  const link=campaignLink(location.origin,c),info=n('div','marketing-stat');info.append(n('span','',channels[c.channel]+' · '+mediums[c.medium]),n('span','',date(c.date)),n('span','',num(c.views)+' visualizações'),n('span','',num(c.clicks)+' cliques'));
  const actions=n('div','actions');actions.append(button('Copiar link',()=>copy(link)),button('Editar',()=>open(c)));
  if(c.caption){actions.append(button('Copiar legenda + link',()=>copy(c.caption+'\n\n'+link)));card.append(head,info,n('p','marketing-link',link),n('p','',c.caption),actions)}else card.append(head,info,n('p','marketing-link',link),actions);
  root.append(card);
 }if(!root.children.length)root.append(n('p','hint','Nenhuma campanha encontrada. Crie uma campanha para começar.'))}
 function calendar(){if(!data)return;const root=$('marketing-calendar'),m=$('marketing-month').value;root.replaceChildren();for(const c of data.items.filter(c=>c.date.startsWith(m+'-')).sort((a,b)=>a.date.localeCompare(b.date))){const row=n('div','marketing-calendar-row');row.append(n('span','marketing-tag',date(c.date)),n('strong','',c.name),n('small','',campaignStates[c.status]),button('Editar',()=>open(c)));root.append(row)}if(!root.children.length)root.append(n('p','hint','Nenhuma publicação planejada para este mês.'))}
 function field(label,type,value,options=[]){const wrap=n('label','',label),input=n(type==='select'?'select':type==='textarea'?'textarea':'input','form-control');if(type==='select'){for(const [v,t] of options){const o=n('option','',t);o.value=v;input.append(o)}}else if(type!=='textarea')input.type=type;input.value=value;wrap.append(input);$('marketing-fields').append(wrap);return input}
 let inputs;
 function open(c=null){if(busy||!data)return;editing=c;newCampaignId=c?.id||'c-'+crypto.randomUUID().replaceAll('-','').slice(0,24);$('marketing-title').textContent=c?'Editar campanha':'Nova campanha';$('marketing-fields').replaceChildren();$('marketing-error').textContent='';
 const targetOptions=[['catalog','Catálogo completo'],...data.products.map(p=>[p.id,p.name])];if(c&& !targetOptions.some(x=>x[0]===c.target))targetOptions.push([c.target,'Produto não disponível']);
 inputs={name:field('Nome da campanha','text',c?.name||''),channel:field('Canal','select',c?.channel||'instagram',Object.entries(channels)),medium:field('Tipo de divulgação','select',c?.medium||'social',Object.entries(mediums)),target:field('Destino','select',c?.target||'catalog',targetOptions),status:field('Situação','select',c?.status||'planned',Object.entries(campaignStates)),date:field('Data planejada','date',c?.date||today()),caption:field('Legenda da divulgação (opcional)','textarea',c?.caption||'')};
 inputs.name.required=inputs.date.required=true;inputs.name.maxLength=100;inputs.caption.maxLength=1500;
 if(c){for(const k of ['channel','medium','target'])inputs[k].disabled=true;$('marketing-fields').append(n('p','hint','Canal, tipo e destino ficam fixos para preservar a atribuição dos links. Crie outra campanha para alterá-los.'))}
 $('marketing-dialog').showModal();
 }
 $('marketing-form').onsubmit=async e=>{e.preventDefault();if(busy)return;const campaign={id:newCampaignId};for(const [k,v] of Object.entries(inputs))campaign[k]=v.value;if(await load({campaign,version:editing?.version||0}))$('marketing-dialog').close()};
 $('marketing-cancel').onclick=()=>{if(!busy)$('marketing-dialog').close()};$('marketing-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('marketing-new').onclick=()=>open();$('marketing-refresh').onclick=()=>load();period.onchange=()=>load();$('marketing-search').oninput=$('marketing-filter').onchange=campaigns;$('marketing-month').onchange=calendar;
 $('marketing-export').onclick=()=>{if(!data)return;const rows=[['Campanha','Canal','Situação','Visualizações','Cliques','Período (dias)'],...data.items.map(c=>[c.name,channels[c.channel],campaignStates[c.status],c.views,c.clicks,data.days])];const url=URL.createObjectURL(new Blob(['\uFEFF',rows.map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=n('a');a.href=url;a.download='meccartplace-marketing.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 load();
})();