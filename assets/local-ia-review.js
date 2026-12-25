import {parseLocalDraft,addLocalDraft,MAX_BYTES} from './local-ia-package.js';
const host=document.querySelector('#ia-local-review');
if(host){
 const input=host.querySelector('[data-ia-file]'),status=host.querySelector('[data-ia-status]'),list=host.querySelector('[data-ia-list]'),clear=host.querySelector('[data-ia-clear]');
 const drafts=[];
 let busy=false;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 function render(){
  list.replaceChildren();clear.disabled=!drafts.length||busy;
  if(!drafts.length){list.append(el('p','✓ Nenhum rascunho nesta sessão.','text-secondary'));return;}
  for(const draft of drafts){
   const card=el('article',undefined,'card panel ia-local-card');
   const header=el('div',undefined,'ia-local-header');header.append(el('h3',draft.theme),el('span','Rascunho local','badge bg-secondary-lt'));card.append(header);
   card.append(el('p',draft.objective),el('p','Checklist local declarado • '+draft.quality.alerts+' alerta(s) • 0 bloqueios declarados','text-secondary'));
   const detail=el('details');detail.append(el('summary','Ler roteiro'),el('div',draft.draft,'ia-local-text'));card.append(detail);
   const audit=el('details');audit.append(el('summary','Integridade e limites'),el('p','Revisão declarada em '+new Date(draft.reviewedAt).toLocaleString('pt-BR')+'; ID '+draft.id),el('p','SHA-256: '+draft.checksum+' (integridade do arquivo, não autenticação do autor).'),el('p','Conteúdo não verificado semanticamente. Não é oferta ao vivo, aprovação do painel ou autorização de publicação.'));card.append(audit);
   list.append(card);
  }
 }
 input.addEventListener('change',async()=>{
  if(busy)return;const files=Array.from(input.files||[]);if(!files.length)return;
  busy=true;input.disabled=true;clear.disabled=true;
  let ok=0,dup=0,errors=0;
  for(const file of files.slice(0,20)){
   try{if(file.size>MAX_BYTES)throw new Error('Arquivo excede o limite.');const draft=await parseLocalDraft(await file.text());if(addLocalDraft(drafts,draft))ok++;else dup++;}catch{errors++;}
  }
  if(files.length>20)errors+=files.length-20;
  status.textContent=ok+' importado(s), '+dup+' repetido(s), '+errors+' rejeitado(s). Nenhum dado enviado ao servidor.';
  busy=false;input.disabled=false;input.value='';render();
 });
 clear.addEventListener('click',()=>{drafts.length=0;status.textContent='Visualização limpa. Os arquivos originais não foram alterados.';render();});
 render();
}
