import { parseCSV, assessImport, CSV_COLUMNS, MAX_PRODUCTS, validProductImage, suggestCategory } from './import-model.js';

export function mountImporter({getProducts,addProducts,pickImage}){
 const $=id=>document.getElementById(id);
 const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 const button=(text,fn)=>{const b=node('button','btn btn-outline-secondary',text);b.type='button';b.onclick=fn;return b};
 const labels={ready:'Pronto para revisão',invalid:'Dados incompletos',duplicate:'Possível duplicado',limit:'Sem espaço'};
 let rows=[], views=new Map(), generation=0;
 function download(){
  const url=URL.createObjectURL(new Blob(['\uFEFF',CSV_COLUMNS.join(';')+'\r\n'],{type:'text/csv;charset=utf-8'}));
  const a=node('a');a.href=url;a.download='meccartplace-modelo-produtos.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function refresh(){
  const existing=getProducts(), results=assessImport(rows,existing);
  const counts={ready:0,invalid:0,duplicate:0,limit:0};let chosen=0;
  for(const r of results){
   counts[r.status]++;
   if(r.status==='ready'&&r.selected!==false)chosen++;
   const v=views.get(r.record);if(!v)continue;
   v.title.textContent=r.product.name||'Produto sem nome';
   v.badge.textContent=labels[r.status];v.badge.dataset.status=r.status;
   v.errors.textContent=r.errors.join(' · ');
   v.checkbox.checked=r.selected!==false;
   v.image.hidden=!validProductImage(r.product.image);if(!v.image.hidden&&v.image.getAttribute('src')!==r.product.image)v.image.src=r.product.image;else if(v.image.hidden)v.image.removeAttribute('src');
   v.suggestion.textContent=r.suggested?'Categoria sugerida automaticamente. Confira antes de importar.':'';
  }
  const stats=$('import-counts');stats.replaceChildren();
  for(const [name,value] of [['Selecionados válidos',chosen],['Dados incompletos',counts.invalid],['Possíveis duplicados',counts.duplicate],['Sem espaço',counts.limit],['Vagas no catálogo',Math.max(0,MAX_PRODUCTS-existing.length)]]){
   const card=node('div','import-stat');card.append(node('strong','',String(value)),node('small','',name));stats.append(card);
  }
  $('import-apply').disabled=chosen===0;
  $('import-apply').textContent='Adicionar '+chosen+' ao rascunho';
  return results;
 }
 function render(){
  const container=$('import-rows');container.replaceChildren();views.clear();
  for(const r of rows){
   const p=r.product, details=node('details','import-row');
   const summary=node('summary'),title=node('strong','',p.name||'Produto sem nome'),badge=node('span','import-state');
   summary.append(node('small','','#'+r.record),title,badge);
   const check=node('input');check.type='checkbox';check.checked=r.selected!==false;check.onchange=()=>{r.selected=check.checked;refresh()};
   const checkLabel=node('label','import-checkbox');checkLabel.append(check,node('span','','Incluir este produto'));
   const errors=node('p','import-errors'),suggestion=node('p','hint');
   const fields=node('div','import-fields');
   const inputs={};
   for(const [key,label,max] of [['name','Nome',140],['category','Categoria',50],['description','Descrição',500],['image','Endereço da imagem',1000],['link','Link do produto',1000]]){
    const wrap=node('label','',label),input=node(key==='description'?'textarea':'input','form-control');input.value=p[key];input.maxLength=max;inputs[key]=input;
    input.oninput=()=>{p[key]=input.value.trim();if(key==='category')r.suggested=false;refresh()};
    wrap.append(input);fields.append(wrap);
   }
   const suggest=button('Sugerir categoria',()=>{const cat=suggestCategory(p.name+' '+p.description);if(cat){p.category=cat;inputs.category.value=cat;r.suggested=true;refresh()}else suggestion.textContent='Nenhuma categoria sugerida. Selecione ou digite uma categoria.'});
   const image=node('img');image.alt='Prévia da imagem';
   const imageBox=node('div','actions');imageBox.append(image,button('Escolher imagem da biblioteca',()=>pickImage(url=>{p.image=url;inputs.image.value=url;refresh()})));
   details.append(summary,checkLabel,errors,suggestion,fields,suggest,imageBox);container.append(details);
   views.set(r.record,{title,badge,errors,checkbox:check,image,suggestion});
  }
  refresh();
 }
 $('import-template').onclick=download;
 $('import-file').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  const token=++generation;rows=[];views.clear();$('import-review').hidden=true;$('import-status').textContent='Lendo arquivo…';
  try{
   if(file.size>500000)throw Error('Arquivo acima de 500 KB.');
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
   if(token!==generation)return;
   rows=parseCSV(text).map(r=>({...r,selected:true}));
   if(!rows.length)throw Error('O arquivo contém apenas o cabeçalho. Preencha os produtos.');
   $('import-status').textContent=rows.length+' registros carregados. Abra cada linha para revisar ou corrigir.';
   $('import-review').hidden=false;render();
  }catch(e){if(token===generation)$('import-status').textContent=e.name==='TypeError'?'Salve o CSV no formato UTF-8 e tente novamente.':e.message}
  finally{if(token===generation)event.target.value=''}
 };
 $('import-select').onclick=()=>{rows.forEach(r=>r.selected=true);refresh()};
 $('import-clear').onclick=()=>{rows.forEach(r=>r.selected=false);refresh()};
 $('import-apply').onclick=()=>{
  const eligible=refresh().filter(r=>r.status==='ready'&&r.selected!==false);
  if(!eligible.length)return;
  const keepVisibility=$('import-visible').checked;
  const products=eligible.map(r=>({...r.product,visible:keepVisibility&&r.product.visible}));
  if(!addProducts(products)){$('import-status').textContent='Não foi possível incluir. Confira o limite do catálogo e tente novamente.';return}
  const ids=new Set(eligible.map(r=>r.record));rows=rows.filter(r=>!ids.has(r.record));
  $('import-status').textContent=products.length+' produtos adicionados ao rascunho. '+(rows.length?rows.length+' registros ainda aguardam revisão.':'Revise o catálogo e publique quando estiver pronto.');
  $('import-review').hidden=rows.length===0;render();
 };
 return {refresh};
}
