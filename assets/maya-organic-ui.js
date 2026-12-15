import { motionStudio } from './maya-motion-ui.js';
import { pilotReel } from './maya-pilot-kit.js';
import { pilotPlayer } from './maya-pilot-player.js';
import { reviewHref } from './editorial-paths.js';
const section=document.getElementById('ficha-criativa');
if(section){
 const select=document.getElementById('maya-organic-product'),status=document.getElementById('maya-organic-status'),
  body=document.getElementById('maya-organic-body');
 const e=(tag,text='',className='')=>{const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;};
 const a=(label,url)=>Object.assign(e('a',label),{href:url});
 const button=label=>Object.assign(e('button',label,'btn btn-outline-primary'),{type:'button'});
 const radioNames={rotina:'Uso no dia a dia',escolha:'O que conferir antes de escolher'};
 const reasonNames={abertura:'Manter a abertura',direto:'Legenda mais direta',contexto:'Mais contexto',fonte:'Fato ou fonte',foto:'Imagem ou autorização'};
 const params=new URLSearchParams(location.search);
 let loaded=false,busy=false;
 async function request(data){
  const response=await fetch('/admin/maya-organic'+(!data&&select.value?'?produto='+encodeURIComponent(select.value):!data&&params.get('produto')&&!loaded?'?produto='+encodeURIComponent(params.get('produto')):''),
   data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
  const reply=await response.json();
  if(!response.ok)throw Error(reply.error||'Ficha indisponível.');
  return reply;
 }
 const block=name=>{const n=e('section','','maya-ficha-block');n.append(e('h3',name));return n;};
 async function act(data,onSuccess){
  if(busy)return;
  busy=true;status.textContent='Preparando…';select.disabled=true;
  try{onSuccess(await request(data));}
  catch(error){status.textContent=error.message;}
  finally{busy=false;select.disabled=false;}
 }
 async function downloadArt(product,artCard){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1080;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#1a151a';ctx.fillRect(0,0,1080,1080);
  ctx.strokeStyle='#cfaa69';ctx.lineWidth=3;ctx.strokeRect(54,54,972,972);
  ctx.textAlign='center';ctx.fillStyle='#edce90';ctx.font='600 36px sans-serif';ctx.fillText('MECCARTPLACE · CURADORIA',540,181);
  const photo=artCard.querySelector('img');
  if(photo){await photo.decode();const ratio=Math.min(520/photo.naturalWidth,360/photo.naturalHeight);
   const w=photo.naturalWidth*ratio,h=photo.naturalHeight*ratio;ctx.drawImage(photo,(1080-w)/2,245+(360-h)/2,w,h);}
  ctx.fillStyle='#faf4ed';ctx.font='700 56px sans-serif';ctx.fillText(product.name,540,photo?690:440,840);
  ctx.font='400 33px sans-serif';ctx.fillText('Conheça a versão antes de escolher',540,photo?765:535,840);
  ctx.fillStyle='#edce90';ctx.font='400 30px sans-serif';ctx.fillText('Publicidade · Link de afiliado',540,900);
  const url=await new Promise(resolve=>canvas.toBlob(blob=>resolve(blob?URL.createObjectURL(blob):null),'image/png'));
  if(!url)throw Error('Não foi possível exportar a arte.');
  const download=a('',url);download.download='maya-'+product.id+'-preview.png';download.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
 }
 function render(data){
  loaded=true;
  select.replaceChildren(...data.products.map(p=>Object.assign(e('option',p.name),{value:p.id})));
  select.value=data.product?.id||'';
  body.replaceChildren();
  if(!data.product){status.textContent='Não há produtos visíveis.';return;}
  status.textContent=data.brief?'Ficha disponível para revisão. Nenhum material é publicado aqui.':'Registre uma fonte confiável antes de criar a peça.';
  const product=data.product, brief=data.brief, grid=e('div','','maya-ficha-grid');
  const facts=block('1. Fatos para criar');
  if(brief){
   facts.append(e('p',brief.variant),e('p',brief.facts),e('p','Para quem faz sentido: '+brief.fits),e('p',brief.caution),e('p','Fonte conferida em '+brief.verifiedOn+'.','hint'));
   const sources=e('ul');
   for(const source of brief.sources){const li=e('li');li.append(Object.assign(a(source.title,source.url),{target:'_blank',rel:'noopener noreferrer'}));sources.append(li);}
   facts.append(sources);
  }
  if(data.reference?.facts?.length){
   const ref=e('details'),list=e('ul');
   ref.append(e('summary','Banco de referências do piloto'),e('p',data.reference.variant,'hint'));
   for(const row of data.reference.facts){
    const url=new URL(row.source);
    if(url.protocol!=='https:'||!['www.mi.com','lattafa.com'].includes(url.hostname))continue;
    const item=e('li',row.statement+' ');
    item.append(Object.assign(a(row.sourceTitle,url.href),{target:'_blank',rel:'noopener noreferrer'}));
    list.append(item);
   }
   ref.append(list,e('p','O banco descreve o produto. Não confirma qual anúncio vende essa versão.','hint'));
   facts.append(ref);
  }
  const details=e('details');details.append(e('summary',brief?'Atualizar a ficha':'Adicionar ficha'));
  const form=e('form'), fields={};
  const field=(key,label,value='',multiline=false)=>{const l=e('label',label),n=e(multiline?'textarea':'input','','form-control');n.value=value;
   n.required=true;l.append(n);form.append(l);fields[key]=n;};
  field('variant','Variante exata',brief?.variant);field('facts','Diferenciais confirmados',brief?.facts,true);
  field('fits','Para quem faz sentido',brief?.fits,true);field('caution','Ressalva',brief?.caution,true);
  field('sourceTitle','Título da fonte',brief?.sources[0]?.title);field('sourceUrl','Endereço HTTPS da fonte',brief?.sources[0]?.url);fields.sourceUrl.type='url';
  const sourceType=e('select','','form-select');for(const [value,label] of [['manufacturer','Fabricante'],['independent','Fonte independente']])
   sourceType.append(Object.assign(e('option',label),{value}));
  sourceType.value=brief?.origin==='independent'?'independent':'manufacturer';
  const sourceLabel=e('label','Tipo de fonte');sourceLabel.append(sourceType);form.append(sourceLabel);
  const att=Object.assign(e('input'),{type:'checkbox',required:true});const attLabel=e('label','Conferi a fonte, a variante e os fatos.');attLabel.prepend(att);
  form.append(attLabel,Object.assign(button('Salvar ficha'),{type:'submit'}));details.append(form);facts.append(details);
  form.onsubmit=ev=>{ev.preventDefault();const fieldValues=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]));
   const {sourceTitle,sourceUrl,...values}=fieldValues;
   const sources=[{title:sourceTitle,url:sourceUrl},...(brief?.sources||[]).slice(1).filter(src=>src.url!==sourceUrl)];
   act({action:'save',productId:product.id,...values,sources,sourceType:sourceType.value,attested:att.checked},render);};
  const art=block('2. Arte para revisão'), artCard=e('div','','maya-art');
  artCard.append(e('small','MECCARTPLACE · Curadoria'),e('strong',product.name),e('span',brief?'Conheça a versão antes de escolher':'Aguardando ficha verificada'));
  if(data.art?.kind==='photo'&&/^\/media\/[a-f0-9]{64}\.webp$/.test(data.art.image)){
   const img=e('img');img.src=data.art.image;img.alt='Foto autorizada da variante';artCard.prepend(img);
  }
  artCard.append(e('small','Publicidade · Link de afiliado'));
  art.append(artCard,e('p',data.art?.kind==='photo'?'Foto com autorização e revisão registradas. O anúncio precisa coincidir na liberação.':'Arte tipográfica, sem foto do fornecedor. Use só imagens com direito confirmado.','hint'),
   a('Abrir referências de imagens','/admin/parceiros#feed-referencia'));
  if(brief){
   const exportBtn=button('Baixar arte de teste (PNG)');
   exportBtn.onclick=async()=>{try{await downloadArt(product,artCard);status.textContent='Arquivo de teste criado. A arte continua para revisão.';}
    catch{status.textContent='Não foi possível baixar a arte conferida.';}};
   art.append(e('p'),exportBtn);
  }
  grid.append(facts,art);body.append(grid);
  if(data.pack?.version===pilotReel.version){
   const pack=block('Reel piloto · chamadas ou música?');
   pack.append(e('p','Vídeo de 15 s, capa e legenda da mesma versão. É uma ilustração, sem foto de fornecedor e sem condições comerciais.','hint'),pilotPlayer());
   const caption=Object.assign(e('textarea','','form-control'),{value:data.pack.caption,rows:6,readOnly:true});
   caption.setAttribute('aria-label','Legenda do Reel piloto');
   const send=button('Preparar pacote para revisão');
   send.onclick=()=>act({action:'queue-kit',productId:product.id,version:data.pack.version},result=>{
    status.textContent=result.created?'Pacote gerado. A régua de conferência continua ativa.':
     result.kit?'Esse pacote já existe.':'Já existe outra versão pendente. Revise ou encerre a versão anterior.';
    if(result.id)status.append(' ',a(result.kit?'Abrir pacote':'Abrir proposta anterior',reviewHref(result.id)));
   });
   pack.append(caption,send,motionStudio(data.art));body.append(pack);
  }
  const drafts=block('3. Dois ângulos de legenda'), pair=e('div','','maya-drafts');
  for(const draft of data.drafts||[]){
   const card=e('article'),title=e('h4',draft.label+(data.learning.preferred===draft.angle?' · sugerido pela Maya':''));
   const caption=Object.assign(e('textarea','','form-control maya-caption'),{value:draft.caption,rows:9,readOnly:true});caption.setAttribute('aria-label',draft.label);
   const send=button('Enviar este ângulo para revisão');
   send.onclick=()=>act({action:'queue',productId:product.id,angle:draft.angle},result=>{
    status.textContent=result.created?'Proposta enviada. Nada foi publicado.':result.pending?'Já há uma proposta pendente para este produto.':'Esta versão já foi decidida.';
    status.append(' ',a('Abrir esta proposta em Revisões',reviewHref(result.id)));
   });
   card.append(title,caption,send);pair.append(card);
  }
  drafts.append(data.drafts?.length?pair:e('p','Adicione os fatos para gerar as duas legendas.'));
  body.append(drafts);
  const result=block('4. Aprendizado a partir do que aconteceu');
  const learn=data.learning;
  result.append(e('p',learn?.preferred?'Sugestão baseada nas suas revisões: '+radioNames[learn.preferred]+'.':'Ainda não há decisões suficientes para sugerir um ângulo.'));
  if(learn){
   const list=e('ul');for(const [id,count] of Object.entries(learn.angles))
    list.append(e('li',radioNames[id]+': '+count.approved+' aprovada(s), '+count.rejected+' recusada(s).'));
   for(const note of learn.notes)list.append(e('li',note.label+': '+note.count+' revisão(ões).'));
   result.append(list);
  }
  const history=e('ul');for(const row of data.recent||[]){const n=e('li');n.append(a(radioNames[row.angle]||'Abrir revisão','/admin/revisoes?id='+encodeURIComponent(row.id)+'#propostas'),
   ' · '+(row.outcome==='applied'?'Aprovada':'Recusada')+(row.reason?' · '+reasonNames[row.reason]:''));history.append(n);}
  result.append(history);
  for(const row of data.outcomes||[]){
   result.append(e('p',row.title+' · '+(row.clicks===null?'Sem cliques registrados':row.clicks+' cliques de campanha no Preview')+
    ' · '+(row.commission?row.commission.approved+' comissão(ões) aprovada(s), '+row.commission.pending+' pendente(s), '+row.commission.reversed+' estornada(s)':'Sem relatório de comissão atribuído')+'.'));
  }
  if(!data.outcomes?.length)result.append(e('p','Sem resultados ligados a uma versão divulgada.','hint'));
  result.append(e('p','Cliques de teste não ensinam o que vende. Comissões vêm do relatório do parceiro e não são estimadas.','hint'));body.append(result);
 }
 function load(){
  if(loaded||busy)return;act(null,render);
 }
 select.onchange=()=>act(null,render);
 if(!location.hash||location.hash==='#ficha-criativa')load();
 document.addEventListener('admin-workspace-change',event=>{if(event.detail==='ficha-criativa')load();});
}
