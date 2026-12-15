const funnel=document.getElementById('funil-organico');
if(funnel){
 const out=funnel.querySelector('#funnel-content'),status=funnel.querySelector('#funnel-status'),refresh=funnel.querySelector('#funnel-refresh');
 const newElement=(tag,text='',c='')=>{const n=document.createElement(tag);n.textContent=text;if(c)n.className=c;return n;};
 const action=(label,href)=>Object.assign(newElement('a',label,'btn btn-outline-secondary'),{href});
 const copy=txt=>{
  const b=newElement('button','Copiar rascunho','btn btn-outline-secondary');b.type='button';b.onclick=async()=>{
   try{await navigator.clipboard.writeText(txt);status.textContent='Texto copiado. Nenhuma mensagem foi enviada.';}
   catch{status.textContent='Não deu para copiar. Selecione o texto do rascunho.';}
  };return b;
 };
 const readiness={
  'needs-review':'A legenda do Redmi ainda precisa de uma decisão editorial.',
  'needs-campaign':'Legenda aprovada. Aguardando o rascunho do Redmi na fila.',
  'needs-shopee':'A campanha do Redmi existe. Registre e confira nela o link da Shopee.',
  'needs-proof':'O link e a versão aprovada ainda precisam coincidir para divulgar.',
  'ready':'O link da Shopee do Redmi está conferido. O envio continua manual.',
 };
 let loading=false,loaded=false;
 async function load(payload){
  if(loading)return;loading=true;refresh.disabled=true;status.textContent='Lendo o piloto…';
  try{
   const res=await fetch('/admin/organic-funnel',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
   const data=await res.json();if(!res.ok)throw Error(data.error||'Funil indisponível.');
   render(data);loaded=true;
  }catch(error){status.textContent=error.message;}
  finally{loading=false;refresh.disabled=false;}
 }
 const card=(n,title,description,text,allow=true)=>{
  const box=newElement('article','','flow-priority');
  box.append(newElement('h3',n+'. '+title),newElement('p',description,'hint'),newElement('p',text));if(allow)box.append(copy(text));
  return box;
 };
 function render(data){
  const {pilot,drafts}=data;status.textContent=readiness[pilot.state];out.replaceChildren();
  const rollout=newElement('details','','clean-card-details');
  rollout.append(newElement('summary','Piloto Redmi: o que medir depois de publicar'),
   newElement('p','Aprovação e registro de envio não significam que o Reel está no ar. Confirme no Instagram. Após 48 horas, compare retenção nos primeiros segundos, visualizações completas e pedidos espontâneos de link. Não use cliques de teste.'),
   action('Abrir pacote editorial no Estúdio','/admin/criativos?produto=redmi-buds-6-play#ficha-criativa'));
  out.append(rollout);
  out.append(card(1,'Descoberta','Story ou enquete sem mandar as pessoas ao site. Use as respostas para descobrir a dúvida mais comum.',drafts.discovery));
  const answer=card(2,'Pedido de indicação','Responda apenas a quem pedir. Não prometa preço, estoque, desconto ou entrega.',
   drafts.reply+(pilot.affiliate?' '+pilot.affiliate:''),pilot.state==='ready');
  if(pilot.campaign){
   const qs='?campanha='+encodeURIComponent(pilot.campaign)+'&produto=redmi-buds-6-play';
   if(pilot.state==='needs-shopee')answer.append(newElement('p','Ao gerar um novo link da Shopee para este piloto, sugiro o Sub ID meccartplaceredmiorg01. Não reaproveite o vínculo do Asad.','hint'));
   answer.append(action(pilot.state==='needs-shopee'?'Registrar link da Shopee':'Conferir o link do Redmi','/admin/marketing'+qs+(pilot.state==='needs-shopee'?'#links-shopee':'#links-afiliado')));
  }else if(pilot.reviewId){
   if(pilot.state==='needs-campaign'){
    const prepare=newElement('button','Preparar rascunho aprovado','btn btn-outline-primary');
    prepare.type='button';prepare.onclick=()=>{prepare.disabled=true;load({action:'prepare_redmi'}).finally(()=>{prepare.disabled=false;});};
    answer.append(prepare);
   }
   answer.append(action('Ver decisão do Redmi','/admin/revisoes?id='+encodeURIComponent(pilot.reviewId)+'#propostas'));
  }
  out.append(answer);
  const site=card(3,'Vitrine quando houver procura',data.nextSite?'Atingiu o sinal inicial. Revise a página antes de divulgar um link público.':
   'Piloto: espere '+data.threshold+' pedidos espontâneos em 7 dias antes de testar o encaminhamento para o site.',drafts.shopLater,data.nextSite);
  site.append(action('Conferir vitrine Preview','/'));out.append(site);
  const measures=newElement('section','','flow-priority');measures.append(newElement('h3','Contagem dos últimos 7 dias'));
  measures.append(newElement('p',data.requests+' pedido(s) espontâneo(s) de link · '+data.links+' resposta(s) com link.','hint'));
  measures.append(newElement('p',data.commission?data.commission.approved+' comissão(ões) aprovada(s) · '+data.commission.pending+' pendente(s) · '+data.commission.reversed+' estornada(s).':'Ainda sem relatório da Shopee atribuído à campanha do Redmi.'));
  measures.append(newElement('p',data.measurement,'hint'),action('Conciliar comissões','/admin/marketing#conciliacao'));
  const form=newElement('form','','quick-actions'),fields={};
  for(const [key,label,value] of [['requests','Pedidos de link recebidos hoje',data.todayRequests],['links','Pessoas a quem enviei o link hoje',data.todayLinks]]){
   const wrap=newElement('label',label),input=Object.assign(newElement('input','','form-control'),{type:'number',min:0,max:200,step:1,value,required:true});
   fields[key]=input;wrap.append(input);form.append(wrap);
  }
  form.append(Object.assign(newElement('button','Salvar totais de hoje','btn btn-outline-primary'),{type:'submit'}));
  form.onsubmit=ev=>{ev.preventDefault();load({date:data.date,requests:Number(fields.requests.value),links:Number(fields.links.value)});};
  measures.append(newElement('p','Conte cada pessoa uma só vez por dia. Não registre nomes, contatos ou cliques de simulação.','hint'),form);
  out.append(measures);
 }
 refresh.onclick=()=>load();
 document.addEventListener('admin-workspace-change',e=>{if(e.detail==='funil-organico'&&!loaded)load();});
 if(location.hash==='#funil-organico')load();
}
