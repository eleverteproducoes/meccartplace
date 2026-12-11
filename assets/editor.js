(() => {
 const $=id=>document.getElementById(id), el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
 const clone=v=>JSON.parse(JSON.stringify(v));
 const key='meccartplace:studio:draft:v2';
 let site, published, dirty=false, busy=false, selected=new Set(), editing=null, decision;
 const groups=[['Abertura',[['headline','Título principal'],['accent','Trecho em destaque'],['intro','Texto de abertura','textarea'],['banner','Imagem principal','url'],['heroButton','Texto do botão']]],['Catálogo',[['catalogTitle','Título da seleção']]],['Destaques',[['featuredTitle','Título'],['featuredText','Descrição','textarea'],['featuredImage','Imagem','url']]],['Sobre e rodapé',[['about','Sobre a marca','textarea'],['footer','Texto do rodapé','textarea']]]];
 const sectionNames={categories:'Categorias',featured:'Destaques',how:'Como funciona',about:'Sobre a marca'};
 const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 const api=async(path,opts={})=>{const r=await fetch(path,{...opts,cache:'no-store'});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'Não foi possível concluir. Tente novamente.');return data};
 function action(label,fn,cls='btn btn-outline-secondary'){const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b}
 function ask(title,text,fn){decision=fn;$('dialog-title').textContent=title;$('dialog-text').textContent=text;$('studio-dialog').showModal()}
 $('dialog-cancel').onclick=()=>$('studio-dialog').close();
 $('dialog-confirm').onclick=()=>{const fn=decision;$('studio-dialog').close();decision=null;fn?.()};
 function mark(){dirty=JSON.stringify(site)!==JSON.stringify(published);let saved=true;try{if(dirty)localStorage.setItem(key,JSON.stringify(site));else localStorage.removeItem(key)}catch{saved=false}
 $('message').textContent=dirty?(saved?'Rascunho salvo neste navegador · não publicado':'Rascunho nesta sessão · não publicado'):'Versão '+site.revision+' publicada';$('publish').disabled=busy||!dirty;$('discard').disabled=busy||!dirty;preview()}
 function field(parent,model,k,label,type='text',max=1000,options=[]){
   const wrap=el('label','studio-field',label), input=el(type==='textarea'?'textarea':type==='select'?'select':'input','form-control');
   if(type==='select'){for(const [v,t] of options){const o=el('option','',t);o.value=v;input.append(o)}}
   else if(type!=='textarea')input.type=type;
   input.value=model[k]??'';input.required=true;input.maxLength=max;
   input.addEventListener('input',()=>{model[k]=input.value;mark()});
   if(type==='url' && ['banner','featuredImage','image'].includes(k)){const image=el('img','studio-thumb');image.alt='Prévia da imagem';const show=()=>{image.hidden=!validImage(input.value);if(!image.hidden)image.src=input.value;else image.removeAttribute('src')};input.addEventListener('input',show);show();const choose=action('Escolher ou enviar imagem',()=>window.StudioMedia.open(url=>{input.value=url;model[k]=url;show();mark()}));const advanced=el('details','media-advanced');advanced.append(el('summary','','Usar endereço externo'),input);wrap.append(image,choose,advanced)}
   else wrap.append(input);
   parent.append(wrap);return input;
 }
 function validImage(v){return /^\/media\/[a-f0-9]{64}\.webp$/.test(v)||/^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\/[^\s]+$/.test(v)}
 function preview(){
  if(!site)return;
  for(const id of ['content-preview','appearance-preview']){
   const target=$(id), f=site.fields;target.replaceChildren();target.dataset.theme=f.theme;target.dataset.layout=f.layout;
   const hero=el('div','preview-hero');hero.append(el('small','','MECCARTPLACE'),el('h3','',f.headline+' '+f.accent),el('p','',f.intro),el('span','preview-cta',f.heroButton));
   if(validImage(f.banner)){const img=el('img');img.alt='';img.src=f.banner;hero.append(img)}
   target.append(hero);
   const enabled=new Set(f.sections.split(','));
   for(const s of f.sectionOrder.split(',')){
    if(s==='catalog'){target.append(el('h3','preview-heading',f.catalogTitle));if(enabled.has('categories'))target.append(el('p','preview-section','Categorias: '+[...new Set(site.products.filter(p=>p.visible).map(p=>p.category))].join(' · ')));const list=el('div','preview-grid');for(const p of site.products.filter(p=>p.visible).slice(0,4)){const card=el('div','preview-product');if(validImage(p.image)){const img=el('img');img.src=p.image;img.alt='';card.append(img)}card.append(el('strong','',p.name));list.append(card)}target.append(list)}
    if(s==='featured'&&enabled.has(s)){const block=el('div','preview-section');block.append(el('strong','',f.featuredTitle),el('p','',f.featuredText));if(validImage(f.featuredImage)){const img=el('img','preview-featured');img.src=f.featuredImage;img.alt='';block.append(img)}target.append(block)}
    if(s==='how'&&enabled.has(s))target.append(el('p','preview-section','Como funciona'));
    if(s==='about'&&enabled.has(s))target.append(el('p','preview-section',f.about));
   }
  }
  const seo=$('seo-preview');seo.replaceChildren(el('small','',location.origin),el('h3','',site.fields.seoTitle),el('p','',site.fields.seoDescription));
 }
 function matching(){const q=normalize($('product-search').value),filter=$('product-filter').value;return site.products.filter(p=>normalize(p.name+' '+p.category).includes(q)&&(filter==='all'||p.visible===(filter==='visible')))}
 function list(){const target=$('items');target.replaceChildren();const rows=matching();$('catalog-count').textContent=rows.length+' de '+site.products.length+' produtos';
  for(const p of rows){const row=el('div','studio-product-row');const check=el('input');check.type='checkbox';check.checked=selected.has(p.id);check.setAttribute('aria-label','Selecionar '+p.name);check.onchange=()=>{if(check.checked)selected.add(p.id);else selected.delete(p.id);bulkState()};
   const img=el('img','product-thumbnail');img.alt='';if(validImage(p.image))img.src=p.image;
   const label=el('div','product-label');label.append(el('strong','',p.name||'Novo produto'),el('small','',p.category||'Sem categoria'));
   const badge=el('span',p.visible?'product-state visible':'product-state',p.visible?'Visível':'Oculto');
   row.append(check,img,label,badge,action('Editar',()=>open(p.id)));target.append(row);
  }if(!rows.length)target.append(el('p','hint','Nenhum produto encontrado.'));bulkState();
 }
 function bulkState(){for(const id of ['bulk-show','bulk-hide'])$(id).disabled=!selected.size;$('select-visible').textContent=selected.size?'Selecionados: '+selected.size+' · limpar':'Selecionar resultados'}
 function open(id){editing=id;const p=site.products.find(v=>v.id===id),box=$('product-detail');box.hidden=false;box.replaceChildren();const head=el('div','panel-header');head.append(el('h2','',p.name||'Novo produto'),action('Fechar edição',()=>{editing=null;box.hidden=true;list()}));box.append(head);
  const grid=el('div','fields');field(grid,p,'name','Nome do produto','text',140);
  const cats=[...new Set(site.products.map(v=>v.category).filter(Boolean).concat(['Perfumes','Eletrônicos','Acessórios para celular','Informática']))];const cat=field(grid,p,'category','Categoria','text',50);const dl=el('datalist');dl.id='category-options';for(const v of cats){const o=el('option');o.value=v;dl.append(o)}cat.setAttribute('list',dl.id);grid.append(dl);
  field(grid,p,'description','Descrição','textarea',500);field(grid,p,'image','Endereço da imagem','url');field(grid,p,'link','Link de afiliado','url');
  const show=el('label','studio-switch','Exibir na vitrine ');const cb=el('input');cb.type='checkbox';cb.checked=p.visible;cb.onchange=()=>{p.visible=cb.checked;mark();list()};show.append(cb);grid.append(show);box.append(grid);
  const actions=el('div','actions');const index=site.products.indexOf(p);
  for(const [text,off] of [['Subir',-1],['Descer',1]]){const b=action(text,()=>{site.products.splice(index,1);site.products.splice(index+off,0,p);mark();list();open(id)});b.disabled=index+off<0||index+off>=site.products.length;actions.append(b)}
  actions.append(action('Duplicar',()=>{if(site.products.length>=100){$('message').textContent='Limite atual: 100 produtos.';return}const copy={...p,id:newId(),name:p.name.slice(0,130)+' (cópia)',visible:false};site.products.splice(index+1,0,copy);mark();list();open(copy.id)}),action('Remover',()=>ask('Remover produto?','A remoção só será aplicada quando publicar.',()=>{site.products=site.products.filter(v=>v.id!==id);selected.delete(id);box.hidden=true;editing=null;mark();list()})));box.append(actions);box.scrollIntoView({block:'nearest'});
 }
 const newId=()=> 'p-'+crypto.randomUUID().replaceAll('-','').slice(0,20);
 function draw(){const content=$('content-fields');content.replaceChildren();for(const [name,items] of groups){const group=el('section','studio-group');group.append(el('h3','',name));for(const [k,label,type] of items)field(group,site.fields,k,label,type,k==='heroButton'?60:1000);content.append(group)}
  const appearance=$('appearance-fields');appearance.replaceChildren();const styles=el('div','studio-group');styles.append(el('h3','','Estilo da vitrine'));
  field(styles,site.fields,'theme','Paleta','select',100,[['signature','Signature · dourado'],['minimal','Minimal · azul'],['midnight','Midnight · verde']]);field(styles,site.fields,'layout','Espaçamento','select',100,[['comfortable','Confortável'],['compact','Compacto']]);appearance.append(styles);
  const sections=el('div','studio-group');sections.append(el('h3','','Seções visíveis'));for(const [k,name] of Object.entries(sectionNames)){const label=el('label','studio-switch',name);const cb=el('input');cb.type='checkbox';cb.checked=site.fields.sections.split(',').includes(k);cb.onchange=()=>{const values=new Set(site.fields.sections.split(',').filter(Boolean));if(cb.checked)values.add(k);else values.delete(k);site.fields.sections=Object.keys(sectionNames).filter(v=>values.has(v)).join(',');mark()};label.append(cb);sections.append(label)}appearance.append(sections);
  const order=el('div','studio-group');order.append(el('h3','','Ordem das seções'),el('p','hint','A abertura permanece no topo. Use os botões para reorganizar as seções da página.'));const orderList=el('div','section-order');order.append(orderList);appearance.append(order);const orderNames={catalog:'Catálogo e categorias',featured:'Destaques',how:'Como funciona',about:'Sobre a marca'};function drawOrder(){orderList.replaceChildren();const keys=site.fields.sectionOrder.split(',');keys.forEach((k,i)=>{const row=el('div','section-order-row');row.append(el('strong','',orderNames[k]));for(const [label,offset] of [['↑',-1],['↓',1]]){const b=action(label,()=>{[keys[i],keys[i+offset]]=[keys[i+offset],keys[i]];site.fields.sectionOrder=keys.join(',');mark();drawOrder()});b.setAttribute('aria-label',(offset<0?'Subir ':'Descer ')+orderNames[k]);b.disabled=i+offset<0||i+offset>=keys.length;row.append(b)}orderList.append(row)})}drawOrder();
  const seo=$('seo-fields');seo.replaceChildren();field(seo,site.fields,'seoTitle','Título para buscadores','text',100);field(seo,site.fields,'seoDescription','Descrição para buscadores','textarea',320);field(seo,site.fields,'email','E-mail de contato','email',1000);
  editing=null;$('product-detail').hidden=true;selected.clear();list();preview();mark();
 }
 function tab(){const ids=['catalogo','conteudo','aparencia','seo','midias','versoes'];const id=ids.includes(location.hash.slice(1))?location.hash.slice(1):'catalogo';for(const k of ids)$(k).hidden=k!==id;for(const a of document.querySelectorAll('.studio-tabs a'))a.toggleAttribute('aria-current',a.hash==='#'+id);if(id==='versoes'&&site)versions();if(id==='midias')window.StudioMedia.refresh()}
 async function versions(){try{const data=await api('/admin/site?revision=list');const s=$('versions');s.replaceChildren();for(const n of data.revisions){const o=el('option','',n===0?'Versão inicial':'Versão '+n+(n===data.current?' · publicada':''));o.value=n;s.append(o)}$('version-status').textContent=''}catch(e){$('version-status').textContent=e.message}}
 function validate(){const f=site.fields;for(const [k,v] of Object.entries(f)){if(k!=='sections'&&!String(v).trim())return 'Preencha todos os textos obrigatórios da vitrine.'}
 if(!validImage(f.banner)||!validImage(f.featuredImage))return 'Confira as imagens da página inicial.';
 if(!/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(f.email))return 'Confira o e-mail de contato.';
 for(const p of site.products){if(!p.name.trim()||!p.category.trim()||!p.description.trim()||!validImage(p.image)||!/^https:\/\/(meli\.la\/[A-Za-z0-9]+|(?:www\.|produto\.)?mercadolivre\.com\.br\/[^\s]+)$/.test(p.link))return 'Confira nome, categoria, descrição, imagem e link de '+(p.name||'novo produto')+'.'}return ''}
 $('add').onclick=()=>{if(site.products.length>=100){$('message').textContent='Limite atual: 100 produtos.';return}const p={id:newId(),name:'',category:'',description:'',image:'',link:'',visible:false};site.products.unshift(p);$('product-search').value='';$('product-filter').value='all';mark();list();open(p.id)};
 $('product-search').oninput=list;$('product-filter').onchange=list;
 $('select-visible').onclick=()=>{if(selected.size)selected.clear();else for(const p of matching())selected.add(p.id);list()};
 for(const [id,v] of [['bulk-show',true],['bulk-hide',false]])$(id).onclick=()=>{for(const p of site.products)if(selected.has(p.id))p.visible=v;selected.clear();mark();list();if(editing)open(editing)};
 $('discard').onclick=()=>ask('Descartar rascunho?','A versão publicada continuará intacta.',()=>{site=clone(published);draw()});
 $('restore').onclick=()=>ask('Carregar versão?','O rascunho atual será substituído; nada será publicado automaticamente.',async()=>{try{const v=await api('/admin/site?revision='+encodeURIComponent($('versions').value));site={...v,revision:published.revision};draw();$('version-status').textContent='Versão carregada como rascunho.'}catch(e){$('version-status').textContent=e.message}});
 $('editor').onsubmit=event=>{event.preventDefault();if(!dirty||busy)return;const error=validate();if(error){$('message').textContent=error;return}ask('Publicar alterações?','As mudanças serão aplicadas à vitrine deste ambiente.',async()=>{busy=true;$('workspace').inert=true;$('publish').disabled=true;$('discard').disabled=true;$('message').textContent='Publicando…';try{const saved=await api('/admin/site',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(site)});site.revision=saved.revision;published=clone(site);mark()}catch(e){$('message').textContent=e.message}finally{busy=false;$('workspace').inert=false;$('publish').disabled=!dirty;$('discard').disabled=!dirty}})};
 window.addEventListener('hashchange',tab);
 api('/admin/site').then(v=>{published=clone(v);site=clone(v);try{const d=JSON.parse(localStorage.getItem(key)||'null');if(d?.revision===v.revision&&d.fields&&Array.isArray(d.products))site={revision:v.revision,fields:{...v.fields,...d.fields},products:d.products}}catch{}$('workspace').hidden=false;draw();tab()}).catch(e=>{$('message').textContent=e.message});
})();