const view=document.getElementById('pacotes-publicacao');
if(view){
 const out=view.querySelector('[data-pack-publication]'),status=view.querySelector('[role=status]'),refresh=view.querySelector('[data-pack-refresh]');
 const key=new URLSearchParams(location.search).get('pacote');
 const api='/admin/campaign-packages';
 let loading=false,selected=false;
 const e=(tag,text,cls)=>{
  const item=document.createElement(tag);if(text)item.textContent=text;if(cls)item.className=cls;return item;
 };
 const link=(label,href)=>Object.assign(e('a',label,'btn btn-outline-primary'),{href});
 const choices={feed:'Capa',reel:'Reel',story:'Story'};
 async function req(url,body){
  const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Não foi possível conferir o pacote.');return data;
 }
 function render(item){
  const row=e('article',null,'card panel'),title=e('h3',item.title);
  row.append(title,e('p',item.status==='approved'?'Aprovado. Nenhum envio é automático.':'Publicação confirmada na conta conectada.','hint'));
  if(item.status==='published'){
   const url=URL.parse(item.receiptUrl||'');
   if(url?.protocol==='https:'&&url.hostname==='www.instagram.com')row.append(link('Ver no Instagram',url.href));
   return row;
  }
  const path=api+'/'+encodeURIComponent(item.id);
  if(item.releaseReady){
   const files=e('div',null,'actions');
   for(const [kind,label] of Object.entries(choices))files.append(link('Baixar '+label,path+'/media?kind='+kind+'&download=1'));
   row.append(files);
   const caption=Object.assign(e('textarea',null,'form-control'),{readOnly:true,value:item.igCaption,rows:4});
   caption.setAttribute('aria-label','Legenda de Instagram aprovada');
   row.append(caption);
  }else row.append(e('p',item.blockedReason||'Conferência de preço ou link pendente.','hint'));
  const form=e('form'),details=e('details'),urlLabel=e('label','Link do post no Instagram após publicar');
  const url=Object.assign(e('input',null,'form-control'),{type:'url',required:true,placeholder:'https://www.instagram.com/reel/…/'});
  const att=Object.assign(e('input'),{type:'checkbox',required:true});
  const attLabel=e('label',' Finalizei este pacote. As cópias temporárias podem ser apagadas; os originais ficam no PC.');
  urlLabel.append(url);attLabel.prepend(att);
  const submit=e('button','Verificar post e concluir','btn btn-outline-primary');submit.type='submit';
  const msg=e('p',null,'hint');msg.setAttribute('role','status');
  form.append(urlLabel,attLabel,submit,msg);
  details.append(e('summary','Confirmar publicação feita no Instagram'),form);
  row.append(details);
  form.onsubmit=async ev=>{
   ev.preventDefault();if(submit.disabled)return;submit.disabled=true;msg.textContent='Conferindo a conta conectada…';
   try{
    await req(path+'/publication',{version:item.version,url:url.value,confirmed:att.checked});
    await load('Publicação verificada. A mídia temporária entrou na limpeza.');
   }catch(err){msg.textContent=err.message;}
   finally{submit.disabled=false;}
  };
  return row;
 }
 async function load(message=''){
  if(loading)return;loading=true;refresh.disabled=true;
  try{
   const {enabled,items}=await req(api);out.replaceChildren();
   if(!enabled){status.textContent='Fila temporária ainda não configurada no Preview.';return;}
   const rows=(items||[]).filter(x=>/^pkg-[a-f0-9]{32}$/.test(x?.id)&&['approved','published'].includes(x.status)&&(!key||x.id===key));
   for(const row of rows)out.append(render(row));
   status.textContent=message||(rows.length?'':'Nenhum pacote aprovado nesta seleção.');
  }catch(err){status.textContent=err.message;}
  finally{loading=false;refresh.disabled=false;}
 }
 refresh.onclick=()=>load();
 const active=()=>{if(!selected){selected=true;load();}};
 document.addEventListener('admin-workspace-change',e=>{if(e.detail==='pacotes-publicacao')active();});
 if(location.hash==='#pacotes-publicacao'||key)active();
}
