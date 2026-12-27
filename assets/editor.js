import { mountImporter } from './studio-import.js';
import { mountCatalogPanel } from './catalog-panel.js';
import { same, replaceProduct } from './catalog-panel-model.js';
import { alignPublishedCatalog,publishedImagePath } from './published-catalog.js';
import { brandDefaults, appearanceDefaults, loginDefaults, bannerStyles, bannerPositions, palettes, brandValues, validBrand, contrast } from './brand-model.js';
(() => {
 const $=id=>document.getElementById(id), el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
 const clone=v=>JSON.parse(JSON.stringify(v));
 const key='meccartplace:studio:draft:v2';
 const hostname=location.hostname;
 const venue=hostname.endsWith('.meccartplace.pages.dev')?'no Preview':hostname==='meccartplace.pages.dev'?'em produção':'neste ambiente';
 $('studio-environment').textContent='Editando a vitrine '+venue+' · '+hostname;
 $('published-site-link').textContent='Ver vitrine '+venue+' ↗';
 let site, published, dirty=false, busy=false, selected=new Set(), editing=null, decision;
 const productPreview=hostname==='feature-control-theme.meccartplace.pages.dev'&&!!$('catalogo')?.classList.contains('catalog-v2');
 let catalogPanel,editWorking=null,editBaseline=null,editNew=false,editRefresh=null,localBaseline=null,localConflict=false,staleDraft=false,locallySaved=true;
 const editDirty=()=>productPreview&&!!editWorking&&(editNew||!same(editWorking,editBaseline));
 function localUnchanged(){
  if(!productPreview)return true;
  try{if(localStorage.getItem(key)!==localBaseline){localConflict=true;return false}}catch{}
  return !localConflict;
 }
 function updateEditState(){
  if(!productPreview||!editWorking)return;
  const dirty=editDirty(),note=$('catalog-edit-note'),save=$('catalog-edit-save');
  if(note)note.textContent=dirty?'Alterações não salvas neste produto.':'Nenhuma alteração neste produto.';
  if(save)save.disabled=!dirty;
  for(const b of document.querySelectorAll('#product-detail [data-saved-only]'))b.disabled=dirty||b.dataset.unavailable==='true';
 }
 function modelChanged(model){if(productPreview&&model===editWorking){updateEditState();editRefresh?.();return}mark()}
 const groups=[['Abertura',[['headline','Título principal'],['accent','Trecho em destaque'],['intro','Texto de abertura','textarea'],['banner','Imagem principal','url'],['heroButton','Texto do botão']]],['Catálogo',[['catalogTitle','Título da seleção']]],['Destaques',[['featuredTitle','Título'],['featuredText','Descrição','textarea'],['featuredImage','Imagem','url']]],['Sobre e rodapé',[['about','Sobre a marca','textarea'],['footer','Texto do rodapé','textarea']]]];
 const sectionNames={categories:'Categorias',featured:'Destaques',how:'Como funciona',about:'Sobre a marca'};
 const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 const api=async(path,opts={})=>{const r=await fetch(path,{...opts,cache:'no-store'});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'Não foi possível concluir. Tente novamente.');return data};
 function action(label,fn,cls='btn btn-outline-secondary'){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
 function ask(title,text,fn,label='Confirmar'){$('dialog-confirm').textContent=label;decision=fn;$('dialog-title').textContent=title;$('dialog-text').textContent=text;$('studio-dialog').showModal()}
 $('dialog-cancel').onclick=()=>$('studio-dialog').close();
 $('dialog-confirm').onclick=()=>{const fn=decision;$('studio-dialog').close();decision=null;fn?.()};
 const statusMessage=(text,state='idle')=>{for(const id of ['message','brand-publish-status','panel-publish-status']){const n=$(id);if(!n)continue;n.textContent=text;n.dataset.state=state}};
 function updatePublishControls(){
  $('publish').disabled=busy||!dirty||(productPreview&&localConflict);
  $('discard').disabled=busy||(!dirty&&!(productPreview&&staleDraft))||(productPreview&&localConflict&&!staleDraft);
 }
 function mark(justPublished=false){
  dirty=JSON.stringify(site)!==JSON.stringify(published);let saved=true;
  try{
   if(productPreview&&!localUnchanged())saved=false;
   else{if(dirty)localStorage.setItem(key,JSON.stringify(site));else localStorage.removeItem(key);if(productPreview)localBaseline=localStorage.getItem(key)}
  }catch{saved=false}
  locallySaved=saved;if(productPreview)document.querySelector('main').classList.toggle('catalog-has-draft',dirty||localConflict);
  const current='Versão '+published.revision+' no ar '+venue+'.';
  if(justPublished){statusMessage('Publicado! '+current,'published')}
  else if(productPreview&&localConflict){statusMessage(current+' Há outro rascunho ou uma revisão anterior neste navegador. Não sobrescreveremos esse conteúdo. '+(staleDraft?'Use Descartar rascunho somente se quiser eliminá-lo.':'Reabra a página para recuperar a versão do outro acesso.'),'error')}
  else if(dirty){statusMessage(current+' '+(saved?'Rascunho salvo apenas neste navegador — clique em Publicar para aplicar no site.':'Rascunho disponível nesta sessão — clique em Publicar para aplicar no site.'),'draft')}
  else{statusMessage(current,'idle')}
  updatePublishControls();preview()
 }
 function field(parent,model,k,label,type='text',max=1000,options=[]){
   const wrap=el('label','studio-field',label), input=el(type==='textarea'?'textarea':type==='select'?'select':'input','form-control');
   if(type==='select'){for(const [v,t] of options){const o=el('option','',t);o.value=v;input.append(o)}}
   else if(type!=='textarea')input.type=type;
   input.value=model[k]??'';input.required=true;input.maxLength=max;
   input.addEventListener('input',()=>{model[k]=input.value;modelChanged(model)});
   if(type==='url' && ['banner','featuredImage','image'].includes(k)){const image=el('img','studio-thumb');image.alt='Prévia da imagem';const show=()=>{image.hidden=!validImage(input.value);if(!image.hidden)image.src=input.value;else image.removeAttribute('src')};input.addEventListener('input',show);show();const choose=action('Escolher ou enviar imagem',()=>window.StudioMedia.open(url=>{input.value=url;model[k]=url;show();modelChanged(model)}));const advanced=el('details','media-advanced');advanced.append(el('summary','','Usar endereço externo'),input);wrap.append(image,choose,advanced)}
   else wrap.append(input);
   parent.append(wrap);return input;
 }
 function validImage(v){return publishedImagePath(v)||/^\/media\/[a-f0-9]{64}\.webp$/.test(v)||/^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\/[^\s]+$/.test(v)}
 function bannerPreview(className,f){
  const hero=el('div',className+' studio-banner-demo');
  hero.dataset.banner=f.brandBanner;
  hero.style.backgroundColor=f.ink;
  hero.style.color=f.textOnInk;
  const copy=el('div'),heading=el('h3','',f.headline+' '),accent=el('span','',f.accent);
  accent.style.color=f.accentOnInk;heading.append(accent);
  const paragraph=el('p','',f.intro);paragraph.style.color=f.textOnInk;
  const cta=el('span','preview-cta',f.heroButton);
  cta.style.backgroundColor=f.accent;cta.style.color=f.buttonText;cta.style.borderRadius=({square:'2px',soft:'8px',pill:'999px'})[f.brandButton];
  copy.append(heading,paragraph,cta);hero.append(copy);
  if(f.brandBanner!=='text'&&validImage(f.banner)){
   const img=el('img');img.alt='';img.src=f.banner;img.style.objectPosition='center '+f.brandBannerFocus;hero.append(img);
  }
  return hero;
 }
 function preview(){
  if(!site)return;
  for(const id of ['content-preview','appearance-preview']){
   const target=$(id), f=site.fields;target.replaceChildren();target.dataset.theme=f.theme;target.dataset.layout=f.layout;const colors=brandValues(f);target.style.setProperty('--pv-ink',colors.ink);target.style.setProperty('--pv-accent',colors.accent);target.style.backgroundColor=colors.paper;
   target.style.color=colors.text;target.append(bannerPreview('preview-hero',colors));
   const enabled=new Set(f.sections.split(','));
   for(const s of f.sectionOrder.split(',')){
    if(s==='catalog'){target.append(el('h3','preview-heading',f.catalogTitle));if(enabled.has('categories'))target.append(el('p','preview-section','Categorias: '+[...new Set(site.products.filter(p=>p.visible).map(p=>p.category))].join(' · ')));const list=el('div','preview-grid');for(const p of site.products.filter(p=>p.visible).slice(0,4)){const card=el('div','preview-product');const all=[p.image,...(Array.isArray(p.images)?p.images:[])].filter((v,i,a)=>validImage(v)&&a.indexOf(v)===i);if(all.length){const img=el('img');img.src=all[0];img.alt='';card.append(img);if(all.length>1){const strip=el('div','');strip.style.cssText='display:flex;gap:4px;margin-top:6px;flex-wrap:wrap';for(const src of all){const tb=el('img','');tb.src=src;tb.alt='';tb.style.cssText='width:26px;height:26px;object-fit:cover;border-radius:4px;cursor:pointer;border:1px solid rgba(0,0,0,.15)';tb.onclick=()=>{img.src=src};strip.append(tb)}card.append(strip)}}card.append(el('strong','',p.name));list.append(card)}target.append(list)}
    if(s==='featured'&&enabled.has(s)){const block=el('div','preview-section');block.append(el('strong','',f.featuredTitle),el('p','',f.featuredText));if(validImage(f.featuredImage)){const img=el('img','preview-featured');img.src=f.featuredImage;img.alt='';block.append(img)}target.append(block)}
    if(s==='how'&&enabled.has(s))target.append(el('p','preview-section','Como funciona'));
    if(s==='about'&&enabled.has(s))target.append(el('p','preview-section',f.about));
   }
  }
  drawBrandPreview();
  drawPanelPreview();
  const seo=$('seo-preview');seo.replaceChildren(el('small','',location.origin),el('h3','',site.fields.seoTitle),el('p','',site.fields.seoDescription));
 }

 function drawBrandFields(){
   const target=$('brand-fields');target.replaceChildren();
   const section=name=>{const g=el('section','studio-group');g.append(el('h3','',name));target.append(g);return g};
   const images=section('Logotipo e ícone');
   for(const [k,label] of [['brandLogo','Logotipo'],['brandFavicon','Ícone da aba (favicon)']]){
     const row=el('div','brand-image-row'), img=el('img','brand-image');img.src=site.fields[k];img.alt=label;
     const text=el('div','brand-image-actions');text.append(el('strong','',label),action('Escolher imagem',()=>window.StudioMedia.open(url=>{site.fields[k]=url;img.src=url;mark()})),action('Usar original',()=>{site.fields[k]=brandDefaults[k];img.src=site.fields[k];mark()}));row.append(img,text);images.append(row);
   }
   field(images,site.fields,'brandLogoSize','Tamanho da logo','select',20,[['small','Pequeno'],['medium','Médio'],['large','Grande']]);
   const colors=section('Cores');
   const presets=el('div','brand-presets');
   for(const [key,label] of [['signature','Signature'],['minimal','Minimal'],['midnight','Midnight']]){
    const b=action(label,()=>{site.fields.theme=key;site.fields.brandColors='preset';mark();drawBrandFields();const select=$('appearance-fields').querySelector('select');if(select)select.value=key});
    const swatches=el('span','brand-swatches');for(const color of palettes[key]){const sw=el('span');sw.style.backgroundColor=color;swatches.append(sw)}b.prepend(swatches);b.setAttribute('aria-pressed',String(site.fields.brandColors==='preset'&&site.fields.theme===key));presets.append(b);
   }colors.append(presets);
   const colorMode=field(colors,site.fields,'brandColors','Modo de cores','select',20,[['preset','Paleta pronta'],['custom','Personalizado']]);
   const custom=el('div','brand-colors');colors.append(custom);
   for(const [k,label] of [['brandAccent','Cor de destaque'],['brandInk','Fundo principal (escuro)'],['brandPaper','Fundo da página (claro)']]){
    const w=el('label','brand-color-row');const input=el('input');input.type='color';input.value=site.fields[k];const code=el('span','',site.fields[k]);w.append(el('span','',label),input,code);
    input.oninput=()=>{site.fields[k]=input.value.toUpperCase();code.textContent=site.fields[k];mark()};custom.append(w);
   }
   const status=el('p','hint');status.id='brand-contrast';custom.append(status);custom.hidden=site.fields.brandColors!=='custom';
   colorMode.addEventListener('change',()=>{custom.hidden=site.fields.brandColors!=='custom';for(const b of presets.children)b.setAttribute('aria-pressed','false');if(site.fields.brandColors==='preset')drawBrandFields()});
   const components=section('Tipografia e componentes');
   field(components,site.fields,'brandFont','Tipografia','select',20,[['modern','Moderna · DM Sans'],['classic','Clássica · Georgia'],['system','Nativa · sistema']]);
   const textMode=field(components,site.fields,'brandTextMode','Cor das letras','select',20,[['default','Automática'],['custom','Personalizar cores']]);
   const textColors=el('div');
   textColors.hidden=site.fields.brandTextMode!=='custom';components.append(textColors);
   for(const [key,label] of [['brandLightText','Texto em fundo claro'],['brandDarkText','Texto em fundo escuro']]){
    const row=el('label','brand-color-row'),input=el('input'),code=el('span','',site.fields[key]);
    input.type='color';input.value=site.fields[key];row.append(el('span','',label),input,code);textColors.append(row);
    input.oninput=()=>{site.fields[key]=input.value.toUpperCase();code.textContent=site.fields[key];mark()};
   }
   textMode.addEventListener('change',()=>{textColors.hidden=site.fields.brandTextMode!=='custom'});
   const textStatus=el('p','hint');textStatus.id='brand-text-contrast';textStatus.setAttribute('role','status');textColors.append(textStatus);
   field(components,site.fields,'brandButton','Formato dos botões','select',20,[['square','Quadrado'],['soft','Suave'],['pill','Cápsula']]);
   field(components,site.fields,'brandCards','Formato dos cartões','select',20,[['square','Quadrado'],['soft','Suave'],['rounded','Arredondado']]);
   field(components,site.fields,'brandHeader','Cabeçalho','select',20,[['normal','Normal'],['sticky','Fixo ao rolar']]);
   field(components,site.fields,'brandFooter','Rodapé','select',20,[['dark','Escuro original'],['matching','Combinar com cabeçalho']]);
   const banner=section('Banner principal');
   const style=field(banner,site.fields,'brandBanner','Tipo de banner','select',20,Object.entries(bannerStyles));
   const focus=field(banner,site.fields,'brandBannerFocus','Foco da imagem','select',20,Object.entries(bannerPositions));
   focus.disabled=site.fields.brandBanner==='text';
   style.addEventListener('change',()=>{focus.disabled=site.fields.brandBanner==='text'});
   const bannerRow=el('div','brand-image-row'),bannerImg=el('img','brand-image');bannerImg.alt='Imagem atual do banner';if(validImage(site.fields.banner))bannerImg.src=site.fields.banner;
   const bannerActions=el('div','brand-image-actions');bannerActions.append(el('strong','','Imagem atual do banner'),action('Trocar imagem do banner',()=>window.StudioMedia.open(url=>{site.fields.banner=url;draw();})));
   bannerRow.append(bannerImg,bannerActions);banner.append(bannerRow);
   drawBrandPreview();
  }
  function drawPanelFields(){
   const target=$('panel-fields');if(!target)return;target.replaceChildren();
   const section=name=>{const g=el('section','studio-group');g.append(el('h3','',name));target.append(g);return g};
   const themeBox=section('Aparência do painel');
   const themeWrap=el('label','studio-field','Tema do painel administrativo');
   const themeSelect=el('select','form-control');
   for(const [v,t] of [['light','Claro'],['dark','Escuro'],['system','Seguir sistema']]){const o=el('option','',t);o.value=v;themeSelect.append(o)}
   const sidebarTheme=$('control-theme');
   if(sidebarTheme){themeSelect.value=sidebarTheme.value;themeSelect.onchange=()=>{sidebarTheme.value=themeSelect.value;sidebarTheme.dispatchEvent(new Event('change'))}}
   themeWrap.append(themeSelect);themeBox.append(themeWrap);
   const login=section('Tela de login do admin');
   field(login,site.fields,'adminLoginStyle','Visual da tela de login','select',20,[['dark','Escuro elegante'],['light','Claro minimalista'],['brand','Usar cores da vitrine']]);
   field(login,site.fields,'adminLoginLogo','Logotipo no login','select',20,[['default','Logo original (MECCARTPLACE)'],['site','Mesmo logotipo da vitrine']]);
   field(login,site.fields,'adminLoginRadius','Formato da caixa','select',20,[['square','Quadrado'],['soft','Suave'],['rounded','Arredondado']]);
   field(login,site.fields,'adminLoginTitle','Título da tela de login','text',80);
   field(login,site.fields,'adminLoginSubtitle','Subtítulo da tela de login','text',160);
   drawPanelPreview();
  }
  function drawPanelPreview(){
   const target=$('panel-login-preview');if(!target||!site)return;target.replaceChildren();
   const f={...loginDefaults,...site.fields},brand=brandValues(f),style=f.adminLoginStyle||'dark';
   const radius=({square:'6px',soft:'18px',rounded:'28px'})[f.adminLoginRadius]||'18px';
   const logoSrc=f.adminLoginLogo==='site'?brand.brandLogo:'/assets/logo.svg';
   const light=style==='light',useBrand=style==='brand';
   target.style.background=light?'#f3f6fb':useBrand?brand.ink:'radial-gradient(circle at top,#22242c 0%,#121318 65%)';
   const card=el('div','login-preview-card');
   card.style.background=light?'#ffffff':'#171719';
   card.style.borderColor=light?'#dce3ed':'rgba(255,255,255,.15)';
   card.style.color=light?'#202b3e':'#ffffff';
   card.style.borderRadius=radius;
   const logoWrap=el('div','login-preview-logo-wrap');
   if(light&&logoSrc==='/assets/logo.svg'){logoWrap.style.background='#171719';logoWrap.style.padding='10px 14px';logoWrap.style.borderRadius='10px'}
   const img=el('img','login-preview-logo');img.src=logoSrc;img.alt='MECCARTPLACE';logoWrap.append(img);
   const h=el('strong','login-preview-title',f.adminLoginTitle||loginDefaults.adminLoginTitle);
   const sub=el('p','login-preview-sub',f.adminLoginSubtitle||loginDefaults.adminLoginSubtitle);sub.style.color=light?'#52647b':'#a1a7b3';
   const inp=el('div','login-preview-input','••••••••');inp.style.background=light?'#ffffff':'#101115';inp.style.borderColor=light?'#cbd5e1':'#323540';inp.style.color=light?'#202b3e':'#ffffff';
   const btn=el('span','login-preview-btn','Entrar no painel');btn.style.background=light?'#385bc9':useBrand?brand.accent:'#D6B66B';btn.style.color=light?'#ffffff':useBrand?brand.buttonText:'#171719';
   card.append(logoWrap,h,sub,inp,btn);target.append(card);
 }
 function drawBrandPreview(){
   if(!site)return;const f=brandValues(site.fields), target=$('brand-preview');if(!target)return;
   target.replaceChildren();
   target.style.backgroundColor=f.paper;target.style.color=f.text;target.style.fontFamily=({modern:'system-ui,sans-serif',classic:'Georgia,serif',system:'system-ui,sans-serif'})[f.brandFont];
   const bar=el('div','brand-demo-browser');const fav=el('img');fav.src=f.brandFavicon;fav.alt='';bar.append(fav,el('span','','MECCARTPLACE · Prévia'));target.append(bar);
   const head=el('div','brand-demo-header');head.style.backgroundColor=f.ink;head.style.color='#fff';const logo=el('img');logo.src=f.brandLogo;logo.alt='MECCARTPLACE';logo.style.width=({small:'36%',medium:'52%',large:'68%'})[f.brandLogoSize];head.append(logo,el('span','',f.brandHeader==='sticky'?'Cabeçalho fixo':'Menu'));target.append(head);
   target.append(bannerPreview('brand-demo-hero',f));
   const grid=el('div','preview-grid');for(const p of site.products.filter(x=>x.visible).slice(0,2)){const card=el('div','preview-product');card.style.borderRadius=({square:'3px',soft:'16px',rounded:'28px'})[f.brandCards];if(validImage(p.image)){const img=el('img');img.src=p.image;img.alt='';card.append(img)}card.append(el('strong','',p.name));grid.append(card)}target.append(grid);
   const foot=el('div','brand-demo-header','MECCARTPLACE');foot.style.backgroundColor=f.brandFooter==='matching'?f.ink:'#111113';foot.style.color='#fff';target.append(foot);
   const contrastError=contrastMessage(site.fields);
   for(const id of ['brand-contrast','brand-text-contrast']){
    const status=$(id);if(!status)continue;
    status.textContent=contrastError||'Contraste válido. A cor do texto dos botões é ajustada automaticamente.';status.classList.toggle('brand-error',Boolean(contrastError));
   }
 }
 $('brand-desktop').onclick=()=>{$('brand-preview').classList.remove('brand-mobile');$('brand-desktop').setAttribute('aria-pressed','true');$('brand-mobile').setAttribute('aria-pressed','false')};
 $('brand-mobile').onclick=()=>{$('brand-preview').classList.add('brand-mobile');$('brand-desktop').setAttribute('aria-pressed','false');$('brand-mobile').setAttribute('aria-pressed','true')};
 $('brand-reset').onclick=()=>ask('Restaurar identidade visual?','As configurações visuais voltarão ao padrão original no rascunho. Produtos e textos serão preservados.',()=>{Object.assign(site.fields,brandDefaults,appearanceDefaults,loginDefaults,{theme:'signature'});draw();mark()});

 function matching(){if(productPreview&&catalogPanel)return catalogPanel.matching();const q=normalize($('product-search').value),filter=$('product-filter').value;return site.products.filter(p=>normalize(p.name+' '+p.category).includes(q)&&(filter==='all'||(filter==='no_local_media'?!String(p.image||'').startsWith('/media/'):p.visible===(filter==='visible'))))}
 function contrastMessage(f){
  const [,ink,paper]=f.brandColors==='custom'?[f.brandAccent,f.brandInk,f.brandPaper]:(palettes[f.theme]||palettes.signature);
  if(contrast(ink,'#FFFFFF')<4.5)return 'O fundo principal (escuro) precisa ser mais escuro para dar contraste ao texto branco.';
  if(contrast(paper,'#171719')<4.5)return 'O fundo da página (claro) precisa ser mais claro para dar contraste ao texto escuro.';
  if(f.brandTextMode==='custom'){
   if(contrast(f.brandDarkText,ink)<4.5)return 'O texto em fundo escuro está com baixo contraste em relação ao fundo principal.';
   if(contrast(f.brandLightText,paper)<4.5||contrast(f.brandLightText,'#FFFFFF')<4.5)return 'O texto em fundo claro precisa ser mais escuro para garantir boa leitura.';
  }
  return validBrand(f)?'':'Ajuste as cores e imagens da identidade visual.';
 }
 function productError(p){
  if(!p.name.trim()||!p.category.trim()||!p.description.trim()||!validImage(p.image)||!/^https:\/\/(meli\.la\/[A-Za-z0-9]+|(?:www\.|produto\.)?mercadolivre\.com\.br\/[^\s]+)$/.test(p.link))
   return 'Confira nome, categoria, descrição, imagem e link de '+(p.name.trim()||'novo produto')+'.';
  return '';
 }
 function list(){if(productPreview&&catalogPanel){catalogPanel.render();return}const target=$('items');target.replaceChildren();const rows=matching();$('catalog-count').textContent=rows.length+' de '+site.products.length+' produtos';
  for(const p of rows){const incomplete=Boolean(productError(p));const row=el('div','studio-product-row'+(incomplete?' is-incomplete':''));const check=el('input');check.type='checkbox';check.checked=selected.has(p.id);check.setAttribute('aria-label','Selecionar '+p.name);check.onchange=()=>{if(check.checked)selected.add(p.id);else selected.delete(p.id);bulkState()};
   const img=el('img','product-thumbnail');img.alt='';if(validImage(p.image))img.src=p.image;
   const allPics=[p.image,...(Array.isArray(p.images)?p.images:[])].filter((v,i,a)=>validImage(v)&&a.indexOf(v)===i);
   const label=el('div','product-label');label.append(el('strong','',p.name||'Novo produto'),el('small','',(p.category||'Sem categoria')+(allPics.length>1?` · ${allPics.length} fotos`:'')));
   if(allPics.length>1){const mini=el('div','');mini.style.cssText='display:flex;gap:4px;margin-top:4px;flex-wrap:wrap';for(const src of allPics){const im=el('img','');im.src=src;im.alt='';im.style.cssText='width:24px;height:24px;object-fit:cover;border-radius:4px;border:1px solid var(--line,#dce3ed)';mini.append(im)}label.append(mini)}
   const badge=el('span',p.visible?'product-state visible':'product-state',p.visible?'Visível':'Oculto');
   row.append(check,img,label);if(incomplete)row.append(el('span','product-state incomplete','Incompleto'));row.append(badge,action('Editar',()=>open(p.id)));const rowActions=el('div','actions catalog-row-actions');rowActions.append(action(p.visible?'Ocultar da vitrine':'Exibir na vitrine',()=>{p.visible=!p.visible;mark();list();if(editing===p.id)open(p.id)}),action('Excluir produto',()=>ask('Excluir produto?',p.name+' será removido quando você publicar. As versões anteriores e o histórico permanecem.',()=>{site.products=site.products.filter(v=>v.id!==p.id);selected.delete(p.id);if(editing===p.id){editing=null;$('product-detail').hidden=true}mark();list()})));row.append(rowActions);target.append(row);
  }if(!rows.length)target.append(el('p','hint','Nenhum produto encontrado.'));bulkState();
 }
 function bulkState(){for(const id of ['bulk-show','bulk-hide'])$(id).disabled=!selected.size;$('select-visible').textContent=selected.size?'Selecionados: '+selected.size+' · limpar':'Selecionar resultados'}
 function closeProduct(){
  const box=$('product-detail');if(productPreview&&box.open)box.close();box.hidden=true;editing=null;editWorking=null;editBaseline=null;editNew=false;editRefresh=null;list();
 }
 function requestClose(){if(editDirty())ask('Descartar alterações deste produto?','O rascunho dos outros produtos será preservado.',closeProduct,'Descartar alterações');else closeProduct()}
 async function saveProduct(){
  const current=editWorking;
  const commit=()=>{
  if(current!==editWorking)return;
  if(!editWorking||!localUnchanged()){$('catalog-edit-note').textContent='Outro rascunho mudou. Reabra a página antes de salvar.';statusMessage('Outro rascunho mudou. Reabra a página antes de salvar.','error');updatePublishControls();return}
  const next=replaceProduct(site.products,clone(editWorking),editBaseline);
  if(!next){$('catalog-edit-note').textContent='O produto mudou durante a edição. Feche e reabra sem sobrescrever a alteração.';return}
  site.products=next;closeProduct();mark();list();
  };
  if(navigator.locks?.request)await navigator.locks.request('meccartplace:catalog-draft',commit);else commit();
 }
 function open(id,newProduct=null){
  const base=newProduct||site.products.find(v=>v.id===id);if(!base)return;
  if(productPreview&&editDirty()&&editing!==id){ask('Descartar alterações deste produto?','O produto em edição não foi salvo.',()=>{closeProduct();open(id,newProduct)},'Descartar alterações');return}
  editing=id;const box=$('product-detail');
  if(productPreview){editBaseline=newProduct?null:clone(base);editWorking=clone(base);editNew=!!newProduct;editRefresh=null;}
  const p=productPreview?editWorking:base;
  box.hidden=false;box.replaceChildren();const head=el('div','panel-header');
  head.append(el('h2','',p.name||'Novo produto'),action('Fechar edição',requestClose));box.append(head);
  const grid=el('div','fields');field(grid,p,'name','Nome do produto','text',140);
  const cats=[...new Set(site.products.map(v=>v.category).filter(Boolean).concat(['Perfumes','Eletrônicos','Acessórios para celular','Informática']))];const cat=field(grid,p,'category','Categoria','text',50);const dl=el('datalist');dl.id='category-options';for(const v of cats){const o=el('option');o.value=v;dl.append(o)}cat.setAttribute('list',dl.id);grid.append(dl);
  field(grid,p,'description','Descrição','textarea',500);field(grid,p,'image','Foto principal','url');
 const extraWrap=el('div','field full');extraWrap.append(el('span','label','Fotos adicionais da galeria (até 6)'));
 const thumbRow=el('div','');thumbRow.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:6px 0';
 const drawExtras=()=>{
   thumbRow.replaceChildren();
   const imgs=Array.isArray(p.images)?p.images:[];
   for(let i=0;i<imgs.length;i++){
     const chip=el('div','');chip.style.cssText='display:flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--line,#dce3ed);border-radius:8px';
     const im=el('img','');im.src=imgs[i];im.alt='';im.style.cssText='width:36px;height:36px;object-fit:cover;border-radius:4px';
     const rm=action('Remover',()=>{p.images.splice(i,1);drawExtras();modelChanged(p);if(typeof refreshProductPreview==='function')refreshProductPreview();});
     chip.append(im,rm);thumbRow.append(chip);
   }
 };
 drawExtras();
 const addLib=action('Adicionar foto da biblioteca',()=>{if(!Array.isArray(p.images))p.images=[];if(p.images.length>=6){$('message').textContent='Limite de 6 fotos adicionais por produto.';return}window.StudioMedia.open(url=>{if(!p.images.includes(url)){p.images.push(url);drawExtras();modelChanged(p);if(typeof refreshProductPreview==='function')refreshProductPreview()}})});
 extraWrap.append(thumbRow,addLib);grid.append(extraWrap);
 field(grid,p,'link','Link de afiliado','url');
  const show=el('label','studio-switch','Exibir na vitrine ');const cb=el('input');cb.type='checkbox';cb.checked=p.visible;cb.onchange=()=>{p.visible=cb.checked;modelChanged(p);if(!productPreview)list()};show.append(cb);grid.append(show);
  const pvBox=el('div','field full');pvBox.style.cssText='padding:14px;border:1px solid var(--line,#dce3ed);border-radius:12px;background:var(--hover,#f8fafc)';
  pvBox.append(el('span','label','Pré-visualização do produto com cada foto'));
  const pvCard=el('div',productPreview?'catalog-edit-preview':'');pvCard.style.cssText='display:grid;grid-template-columns:160px minmax(0,1fr);gap:14px;align-items:start;margin-top:8px';
  const pvMain=el('img','');pvMain.alt=p.name||'Prévia';pvMain.style.cssText='width:160px;height:160px;object-fit:cover;border-radius:10px;border:1px solid var(--line,#dce3ed);background:#fff';
  const pvRight=el('div','');
  const pvTitle=el('strong','',p.name||'Novo produto');pvTitle.style.display='block';
  const pvCat=el('small','',p.category||'Sem categoria');pvCat.style.cssText='color:var(--muted,#64748b);display:block;margin-bottom:6px';
  const pvDesc=el('p','',p.description||'');pvDesc.style.cssText='font-size:13px;margin:0 0 10px';
  const pvThumbs=el('div','');pvThumbs.style.cssText='display:flex;flex-wrap:wrap;gap:6px';
  const refreshProductPreview=()=>{
    const all=[p.image,...(Array.isArray(p.images)?p.images:[])].filter((v,i,a)=>validImage(v)&&a.indexOf(v)===i);
    pvTitle.textContent=p.name||'Novo produto';
    pvCat.textContent=p.category||'Sem categoria';
    pvDesc.textContent=p.description||'';
    pvMain.hidden=!all.length;
    if(all.length&&!all.includes(pvMain.getAttribute('src')))pvMain.src=all[0];
    pvThumbs.replaceChildren();
    all.forEach((src,idx)=>{
      const b=document.createElement('button');b.type='button';b.style.cssText='padding:0;border:2px solid '+(idx===0?'var(--accent,#385bc9)':'transparent')+';border-radius:6px;overflow:hidden;cursor:pointer;background:#fff;width:44px;height:44px';
      const im=el('img','');im.src=src;im.alt='Foto '+(idx+1);im.style.cssText='width:100%;height:100%;object-fit:cover;display:block';
      b.onclick=()=>{pvMain.src=src;Array.from(pvThumbs.children).forEach(c=>c.style.borderColor='transparent');b.style.borderColor='var(--accent,#385bc9)'};
      b.append(im);pvThumbs.append(b);
    });
  };
  if(productPreview)editRefresh=refreshProductPreview;
  refreshProductPreview();
  grid.addEventListener('input',refreshProductPreview);
  pvRight.append(pvTitle,pvCat,pvDesc,pvThumbs);pvCard.append(pvMain,pvRight);pvBox.append(pvCard);
  box.append(grid,pvBox);
  const actions=el('div','actions');const index=site.products.findIndex(v=>v.id===id);
  if(productPreview){
   if(!newProduct){
    for(const [text,off] of [['Subir',-1],['Descer',1]]){
     const b=action(text,()=>{if(editDirty())return;const [v]=site.products.splice(index,1);site.products.splice(index+off,0,v);mark();list();open(id)});
     b.dataset.savedOnly='true';b.dataset.unavailable=String(index+off<0||index+off>=site.products.length);actions.append(b);
    }
    const duplicate=action('Duplicar',()=>{if(editDirty()||site.products.length>=100)return;const copy={...clone(p),id:newId(),name:p.name.slice(0,130)+' (cópia)',visible:false};closeProduct();open(copy.id,copy)});
    duplicate.dataset.savedOnly='true';actions.append(duplicate);
    const deleteButton=action('Excluir produto',()=>{if(editDirty())return;removeDraftProduct(id)},'btn btn-outline-danger');
    deleteButton.dataset.savedOnly='true';actions.append(deleteButton);
   }
   box.append(actions);
   const footer=el('div','catalog-edit-footer'),note=el('span','',''),footerActions=el('div','actions');note.id='catalog-edit-note';note.setAttribute('role','status');
   const save=action('Salvar rascunho do produto',saveProduct,'btn btn-primary');save.id='catalog-edit-save';footerActions.append(save,action('Cancelar',requestClose));footer.append(note,footerActions);box.append(footer);
   if(!box.open)box.showModal();box.scrollTop=0;updateEditState();
   return;
  }
  for(const [text,off] of [['Subir',-1],['Descer',1]]){const b=action(text,()=>{site.products.splice(index,1);site.products.splice(index+off,0,p);mark();list();open(id)});b.disabled=index+off<0||index+off>=site.products.length;actions.append(b)}
  actions.append(action('Duplicar',()=>{if(site.products.length>=100){$('message').textContent='Limite atual: 100 produtos.';return}const copy={...p,...(Array.isArray(p.images)?{images:[...p.images]}:{}),id:newId(),name:p.name.slice(0,130)+' (cópia)',visible:false};site.products.splice(index+1,0,copy);mark();list();open(copy.id)}),action('Excluir produto',()=>ask('Excluir produto?',p.name+' será removido da vitrine quando você publicar. O histórico de versões será mantido.',()=>{site.products=site.products.filter(v=>v.id!==id);selected.delete(id);box.hidden=true;editing=null;mark();list()})));box.append(actions);box.scrollIntoView({block:'nearest'});
 }
 function removeDraftProduct(id){
  const p=site.products.find(x=>x.id===id);if(!p)return;
  ask('Excluir produto?',p.name+' será removido quando você publicar. As versões anteriores e o histórico permanecem.',()=>{
   site.products=site.products.filter(v=>v.id!==id);selected.delete(id);if(editing===id)closeProduct();mark();list();
  });
 }
 const newId=()=> 'p-'+crypto.randomUUID().replaceAll('-','').slice(0,20);
 function draw(){const content=$('content-fields');content.replaceChildren();for(const [name,items] of groups){const group=el('section','studio-group');group.append(el('h3','',name));for(const [k,label,type] of items)field(group,site.fields,k,label,type,k==='heroButton'?60:1000);content.append(group)}
  const appearance=$('appearance-fields');appearance.replaceChildren();const styles=el('div','studio-group');styles.append(el('h3','','Estilo da vitrine'));
  field(styles,site.fields,'theme','Paleta','select',100,[['signature','Signature · dourado'],['minimal','Minimal · azul'],['midnight','Midnight · verde']]);field(styles,site.fields,'layout','Espaçamento','select',100,[['comfortable','Confortável'],['compact','Compacto']]);appearance.append(styles);
  const sections=el('div','studio-group');sections.append(el('h3','','Seções visíveis'));for(const [k,name] of Object.entries(sectionNames)){const label=el('label','studio-switch',name);const cb=el('input');cb.type='checkbox';cb.checked=site.fields.sections.split(',').includes(k);cb.onchange=()=>{const values=new Set(site.fields.sections.split(',').filter(Boolean));if(cb.checked)values.add(k);else values.delete(k);site.fields.sections=Object.keys(sectionNames).filter(v=>values.has(v)).join(',');mark()};label.append(cb);sections.append(label)}appearance.append(sections);
  const order=el('div','studio-group');order.append(el('h3','','Ordem das seções'),el('p','hint','A abertura permanece no topo. Use os botões para reorganizar as seções da página.'));const orderList=el('div','section-order');order.append(orderList);appearance.append(order);const orderNames={catalog:'Catálogo e categorias',featured:'Destaques',how:'Como funciona',about:'Sobre a marca'};function drawOrder(){orderList.replaceChildren();const keys=site.fields.sectionOrder.split(',');keys.forEach((k,i)=>{const row=el('div','section-order-row');row.append(el('strong','',orderNames[k]));for(const [label,offset] of [['↑',-1],['↓',1]]){const b=action(label,()=>{[keys[i],keys[i+offset]]=[keys[i+offset],keys[i]];site.fields.sectionOrder=keys.join(',');mark();drawOrder()});b.setAttribute('aria-label',(offset<0?'Subir ':'Descer ')+orderNames[k]);b.disabled=i+offset<0||i+offset>=keys.length;row.append(b)}orderList.append(row)})}drawOrder();
  drawBrandFields();
  drawPanelFields();
  const seo=$('seo-fields');seo.replaceChildren();field(seo,site.fields,'seoTitle','Título para buscadores','text',100);field(seo,site.fields,'seoDescription','Descrição para buscadores','textarea',320);field(seo,site.fields,'email','E-mail de contato','email',1000);
  if(productPreview)closeProduct();else{editing=null;$('product-detail').hidden=true}selected.clear();list();preview();mark();
 }
 function tab(){const ids=['catalogo','importar','conteudo','aparencia','marca','painel','seo','midias','versoes'];const id=ids.includes(location.hash.slice(1))?location.hash.slice(1):'catalogo';
 if(productPreview&&editing&&id!=='catalogo'){if(editDirty()){location.hash='catalogo';requestClose();return}closeProduct()}
 if(productPreview){const main=document.querySelector('main'),link=[...document.querySelectorAll('.studio-tabs a')].find(a=>a.hash==='#'+id);main.classList.toggle('catalog-mode',id==='catalogo');$('studio-environment').textContent=id==='catalogo'?'Gerencie os produtos da vitrine no Preview.':'Editando a vitrine '+venue+' · '+hostname;if(link)main.querySelector('.page-header h1').textContent=link.textContent}
 for(const k of ids)$(k).hidden=k!==id;for(const a of document.querySelectorAll('.studio-tabs a')){if(a.hash==='#'+id)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')}if(id==='versoes'&&site)versions();if(id==='midias')window.StudioMedia.refresh();if(id==='importar'&&site)importer.refresh()}
 async function versions(){try{const data=await api('/admin/site?revision=list');const s=$('versions');s.replaceChildren();for(const n of data.revisions){const o=el('option','',n===0?'Versão inicial':'Versão '+n+(n===data.current?' · publicada':''));o.value=n;s.append(o)}$('version-status').textContent=''}catch(e){$('version-status').textContent=e.message}}
 function validate(){const f=site.fields;if(!validBrand(f))return {tab:'marca',message:contrastMessage(f)};for(const [k,v] of Object.entries(f)){if(k!=='sections'&&!String(v).trim())return {tab:['seoTitle','seoDescription','email'].includes(k)?'seo':k.startsWith('adminLogin')?'painel':'conteudo',message:'Preencha todos os textos obrigatórios da vitrine.'}}
 if(!validImage(f.banner)||!validImage(f.featuredImage))return {tab:'conteudo',message:'Confira as imagens da página inicial.'};
 if(!/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(f.email))return {tab:'seo',message:'Confira o e-mail de contato.'};
 for(const p of site.products){const err=productError(p);if(err)return {tab:'catalogo',productId:p.id,message:err}}return null}
 $('sync-published-catalog').onclick=()=>ask('Aplicar seleção publicada?','O rascunho ficará com Samsung WindFree, Redmi Buds 6 Play preto e Apple 20 W visíveis. Os demais ficam ocultos, sem exclusão. Publique o rascunho para aplicar.',()=>{site=alignPublishedCatalog(site);selected.clear();if(productPreview)closeProduct();else{editing=null;$('product-detail').hidden=true}mark();list();preview()});
 $('add').onclick=()=>{if(site.products.length>=100){$('message').textContent='Limite atual: 100 produtos.';return}const p={id:newId(),name:'',category:'',description:'',image:'',link:'',visible:false};if(productPreview){open(p.id,p);return}site.products.unshift(p);$('product-search').value='';$('product-filter').value='all';mark();list();open(p.id)};
 function filterProducts(){
  selected.clear();if(productPreview)catalogPanel?.reset();
  list();
 }
 $('product-search').oninput=filterProducts;
 $('product-filter').onchange=filterProducts;
 $('select-visible').onclick=()=>{if(selected.size)selected.clear();else for(const p of matching())selected.add(p.id);list()};
 for(const [id,v] of [['bulk-show',true],['bulk-hide',false]])$(id).onclick=()=>{for(const p of site.products)if(selected.has(p.id))p.visible=v;selected.clear();mark();list();if(editing)open(editing)};
 $('discard').onclick=()=>ask('Descartar rascunho?','A versão publicada continuará intacta.',()=>{if(productPreview&&staleDraft){try{localBaseline=localStorage.getItem(key)}catch{}localConflict=false;staleDraft=false}site=clone(published);draw()});
 $('restore').onclick=()=>ask('Carregar versão?','O rascunho atual será substituído; nada será publicado automaticamente.',async()=>{try{const v=await api('/admin/site?revision='+encodeURIComponent($('versions').value));site={...v,revision:published.revision};draw();$('version-status').textContent='Versão carregada como rascunho.'}catch(e){$('version-status').textContent=e.message}});
 $('editor').onsubmit=event=>{
  event.preventDefault();
  if(!dirty||busy)return;
  if(productPreview&&(editDirty()||!localUnchanged())){statusMessage('Salve ou descarte a edição aberta e resolva conflitos do rascunho antes de publicar.','error');updatePublishControls();return}
  const error=validate();
  if(error){
   if(location.hash.slice(1)!==error.tab)location.hash=error.tab;else tab();
   if(error.productId)open(error.productId);
   statusMessage(error.message,'error');
   return;
  }
  const nextRevision=site.revision+1;
  const removed=published.products.filter(p=>!site.products.some(item=>item.id===p.id));
  const warning=removed.length?' Produtos removidos: '+removed.map(p=>p.name).join(', ')+'.':'';
  ask('Publicar '+venue+'?','Todo o rascunho será aplicado à vitrine '+hostname+' na versão '+nextRevision+'.'+warning,async()=>{
   if(busy)return;
   busy=true;
   $('workspace').inert=true;
   updatePublishControls();
   statusMessage('Publicando '+venue+'…','idle');
   try{
    const saved=await api('/admin/site',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(site)});
    if(saved.revision!==nextRevision)throw Error('A publicação não foi confirmada pelo servidor. O rascunho foi preservado.');
    site.revision=saved.revision;published=clone(site);
    mark();if(productPreview){list();catalogPanel.load()}
    const url='/?v='+saved.revision;
    $('published-site-link').href=url;
    statusMessage('Versão salva. Conferindo a vitrine…','idle');
    try{
     const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});
     const html=await response.text();
     const revision=html.match(/<body\b[^>]*\bdata-site-revision="(\d+)"/i)?.[1];
     if(!response.ok||revision!==String(saved.revision))throw Error();
     mark(true);
    }catch{
     statusMessage('Versão '+saved.revision+' salva, mas ainda sem confirmação na vitrine. Use “Ver vitrine” para conferir antes de publicar novamente.','error');
    }
   }catch(e){statusMessage(e.message,'error')}
   finally{busy=false;$('workspace').inert=false;updatePublishControls()}
  },'Publicar '+venue);
 };
 const importer=mountImporter({getProducts:()=>site?.products??[],addProducts:products=>{if(!site||busy)return false;if(site.products.length+products.length>100)return false;site.products.push(...products.map(p=>({...p,id:newId()})));mark();list();return true},pickImage:cb=>window.StudioMedia.open(cb)});
 let restoredBackup=null, backupGeneration=0;
 $('backup-file').onchange=async event=>{
  const file=event.target.files[0], generation=++backupGeneration;restoredBackup=null;$('backup-restore').disabled=true;
  if(!file)return;
  $('backup-status').textContent='Validando backup…';
  try{if(file.size>500000)throw Error('Arquivo acima de 500 KB.');const data=await api('/admin/backup',{method:'POST',headers:{'Content-Type':'application/json'},body:await file.text()});if(generation!==backupGeneration)return;restoredBackup=data.site;$('backup-status').textContent='Backup validado · '+restoredBackup.products.length+' produtos. A publicação atual não foi alterada.';$('backup-restore').disabled=false}catch(e){if(generation===backupGeneration)$('backup-status').textContent=e.message}finally{if(generation===backupGeneration)event.target.value=''}
 };
 $('backup-restore').onclick=()=>{if(!restoredBackup||busy)return;const restore=restoredBackup;ask('Carregar backup?','O rascunho atual será substituído. Nada será publicado automaticamente.',()=>{if(restore.revision!==published.revision){$('backup-status').textContent='A versão mudou. Valide o backup novamente.';return}site=clone(restore);draw();mark();restoredBackup=null;$('backup-restore').disabled=true;$('backup-status').textContent='Backup carregado no rascunho. Revise e publique quando desejar.'})};
 window.addEventListener('hashchange',tab);
 if(productPreview){
  catalogPanel=mountCatalogPanel({getSite:()=>site,getPublished:()=>published,selection:selected,open,remove:removeDraftProduct,validImage,productError,bulkState,toggle:id=>{
   const p=site.products.find(x=>x.id===id);if(p){p.visible=!p.visible;mark();list()}
  }});
  $('product-detail').addEventListener('cancel',event=>{event.preventDefault();requestClose()});
  window.addEventListener('beforeunload',event=>{if(editDirty()||dirty&&!locallySaved){event.preventDefault();event.returnValue=''}});
  window.addEventListener('storage',event=>{if(event.key===key&&event.newValue!==localBaseline){localConflict=true;staleDraft=false;locallySaved=false;if(site){statusMessage('Outro acesso alterou o rascunho. Reabra a página antes de publicar.','error');updatePublishControls()}}});
 }
 api('/admin/site').then(v=>{
  published=clone(v);site=clone(v);
  try{localBaseline=localStorage.getItem(key);const d=JSON.parse(localBaseline||'null');
   if(d?.revision===v.revision&&d.fields&&Array.isArray(d.products))site={revision:v.revision,fields:{...v.fields,...d.fields},products:d.products};
   else if(productPreview&&d?.fields&&Array.isArray(d.products)){localConflict=true;staleDraft=true;}
  }catch{}
  $('workspace').hidden=false;draw();tab();if(productPreview)catalogPanel.load();
 }).catch(e=>{$('message').textContent=e.message});
})();
