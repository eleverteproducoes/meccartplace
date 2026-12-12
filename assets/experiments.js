import {channels} from './marketing-model.js';

const $=id=>document.getElementById('experiment-'+id);
const dates=value=>value.split('-').reverse().join('/');
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const decisions={repeat:'Repetir',adjust:'Ajustar',stop:'Pausar',inconclusive:'Inconclusivo'};
const make=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
let data=null,submit,busy=false;
const fields=$('fields'),dialog=$('dialog');

async function request(body){
 const response=await fetch('/admin/experiment-data',{
  headers:{Accept:'application/json',...(body&&{'Content-Type':'application/json'})},
  cache:'no-store',...(body&&{method:'POST',body:JSON.stringify(body)}),
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(result.error||'Caderno indisponível.');
 return result;
}

function field(label,tag,type,options=[]){
 const wrap=make('label',label);
 const input=make(tag,null,'form-control');
 if(type)input.type=type;
 for(const [value,text] of options)input.add(new Option(text,value));
 input.required=true;
 wrap.append(input);fields.append(wrap);
 return input;
}

function open(row=null){
 fields.replaceChildren();$('error').textContent='';
 $('title').textContent=row?'Registrar conclusão':'Planejar experimento';
 if(row){
  const options=Object.entries(decisions).filter(([key])=>data.today>row.ends||key==='inconclusive');
  const decision=field('Decisão','select',null,options);
  const conclusion=field('Conclusão e próximo passo','textarea');conclusion.maxLength=500;
  submit=()=>({action:'close',id:row.id,decision:decision.value,conclusion:conclusion.value});
 }else{
  const name=field('Nome','input','text');name.maxLength=80;
  const hypothesis=field('Hipótese','textarea');hypothesis.maxLength=300;
  const campaign=field('Campanha da oferta','select',null,data.campaigns.map(c=>[c.id,c.name+' · '+(channels[c.channel]||c.channel)]));
  const starts=field('Início (UTC)','input','date');starts.value=data.today;
  const ends=field('Fim (UTC)','input','date');
  ends.value=new Date(Date.parse(data.today)+6*86400000).toISOString().slice(0,10);
  starts.addEventListener('change',()=>{ends.min=starts.value;});
  ends.min=starts.value;
  const id=crypto.randomUUID();
  submit=()=>({action:'create',id,name:name.value,hypothesis:hypothesis.value,campaign:campaign.value,starts:starts.value,ends:ends.value});
 }
 dialog.showModal();
 fields.querySelector('input,textarea,select')?.focus();
}

async function load(){
 try{data=await request();render();}
 catch(error){$('status').textContent=error.message;}
}

function render(){
 $('status').textContent=!data.campaigns.length?'Crie uma campanha específica para um produto para iniciar um teste.':
  !data.rows.length?'Nenhum experimento registrado.':'';
 $('new').disabled=!data.campaigns.length;
 $('list').replaceChildren(...data.rows.map(row=>{
  const item=make('article',null,'marketing-campaign');
  item.append(make('h3',row.name),make('p',row.hypothesis),
   make('p',row.campaign_name+' · '+(channels[row.channel]||row.channel)+' · '+dates(row.starts)+' a '+dates(row.ends),'hint'),
   make('p',row.views+' visualizações · '+row.clicks+' cliques · '+money.format(row.confirmed/100)+' em comissões conciliadas'));
  if(row.decision)item.append(make('strong',decisions[row.decision]),make('p',row.conclusion));
  else{
   const state=data.today<row.starts?'Planejado':data.today<=row.ends?'Em observação':'Pronto para concluir';
   const close=make('button','Registrar conclusão','btn btn-outline-secondary');close.type='button';close.onclick=()=>open(row);
   item.append(make('p',state,'hint'),close);
  }
  return item;
 }));
}

$('new').onclick=()=>open();
$('cancel').onclick=()=>{if(!busy)dialog.close();};
dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
$('form').addEventListener('submit',async event=>{
 event.preventDefault();
 if(busy||!submit)return;
 busy=true;$('save').disabled=$('cancel').disabled=true;$('error').textContent='';
 try{data=await request(submit());dialog.close();render();}
 catch(error){$('error').textContent=error.message;}
 finally{busy=false;$('save').disabled=$('cancel').disabled=false;}
});
document.addEventListener('marketing-saved',load);
load();
