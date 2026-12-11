// Importação local e determinística: não consulta nem inventa informações comerciais.
export const MAX_PRODUCTS=100;
export const CSV_COLUMNS=['nome','categoria','descricao','imagem','link','visivel'];
const norm=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const aliases={nome:'name',name:'name',produto:'name',categoria:'category',category:'category',descricao:'description',description:'description',imagem:'image',image:'image',foto:'image',link:'link',url:'link',link_afiliado:'link',visivel:'visible',visible:'visible'};
export function parseCSV(text){
 text=String(text).replace(/^\uFEFF/,'');
 if(text.length>500000)throw Error('Arquivo muito grande. Limite de 500 KB.');
 let commas=0,semis=0,quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){i++;continue}quoted=!quoted}else if(!quoted){if(c==='\n'||c==='\r')break;if(c===',')commas++;if(c===';')semis++}}
 const delimiter=semis>commas?';':',',rows=[];let row=[],value='',state='start';
 const cell=()=>{row.push(value);value='';state='start'};
 const line=()=>{cell();if(row.some(v=>v.trim()!==''))rows.push(row);row=[];if(rows.length>501)throw Error('Limite de 500 linhas por arquivo.')};
 for(let i=0;i<text.length;i++){
  const c=text[i];if(state==='quoted'){if(c==='"'){if(text[i+1]==='"'){value+='"';i++}else state='closed'}else value+=c;continue}
  if(c===delimiter){cell();continue}
  if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue}
  if(state==='closed'){if(c===' '||c==='\t')continue;throw Error('CSV inválido: texto após aspas de fechamento.')}
  if(c==='"'){if(state!=='start')throw Error('CSV inválido: aspas fora de um campo.');state='quoted';continue}
  state='plain';value+=c;
 }
 if(state==='quoted')throw Error('CSV inválido: aspas não fechadas.');
 if(row.length||value||state==='closed')line();
 if(!rows.length)throw Error('Arquivo vazio.');
 const columns=rows.shift().map(v=>{const k=norm(v).replace(/ /g,'_');return Object.hasOwn(aliases,k)?aliases[k]:''});
 const known=columns.filter(Boolean);if(new Set(known).size!==known.length)throw Error('Existem colunas repetidas no cabeçalho.');
 if(!columns.includes('name')||!columns.includes('link'))throw Error('O CSV precisa ter as colunas nome e link. Baixe o modelo.');
 return rows.map((r,i)=>{
  if(r.length!==columns.length)throw Error('Registro '+(i+1)+' tem número incorreto de colunas.');
  const p={name:'',category:'',description:'',image:'',link:'',visible:false};
  for(let j=0;j<columns.length;j++){const k=columns[j];if(!k)continue;p[k]=k==='visible'?['sim','true','1','yes'].includes(norm(r[j])):r[j].trim()}
  const suggested=!p.category?suggestCategory(p.name+' '+p.description):'';
  if(suggested)p.category=suggested;
  return {record:i+1,product:p,suggested:Boolean(suggested)};
 });
}
export function suggestCategory(text){
 const t=norm(text);
 if(/\b(perfume|fragrancia|eau de parfum|eau de toilette|lattafa|edp|edt)\b/.test(t))return 'Perfumes';
 if(/\b(carregador|cabo usb|capa para celular|pelicula|adaptador de energia|power bank)\b/.test(t))return 'Acessórios para celular';
 if(/\b(teclado|mouse|ssd|memoria ram|placa mae|notebook|monitor de computador|webcam)\b/.test(t))return 'Informática';
 if(/\b(fone|fones|earbuds|buds|smartwatch|caixa de som|bluetooth)\b/.test(t))return 'Eletrônicos';
 return '';
}
export function validAffiliate(v){
 if(typeof v!=='string'||v.length>1000)return false;
 if(!/^https:\/\/(meli\.la\/[A-Za-z0-9]+|(?:www\.|produto\.)?mercadolivre\.com\.br\/[^\s]+)$/.test(v))return false;
 try{const u=new URL(v);return !u.username&&!u.password&&!u.port&&['meli.la','mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br'].includes(u.hostname)}catch{return false}
}
export function validProductImage(v){
 if(typeof v!=='string'||v.length>1000)return false;
 return /^\/media\/[a-f0-9]{64}\.webp$/.test(v)||/^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\/[^\s]+$/.test(v);
}
export function productErrors(p){
 const e=[];
 for(const [k,label,max] of [['name','Nome',140],['category','Categoria',50],['description','Descrição',500]])if(typeof p[k]!=='string'||!p[k].trim()||p[k].length>max)e.push(label+' ausente ou acima de '+max+' caracteres');
 if(!validAffiliate(p.link))e.push('Link fora do formato permitido');
 if(!validProductImage(p.image))e.push('Selecione uma imagem válida');
 return e;
}
export function duplicateKeys(p){
 const keys=[];if(p.name?.trim())keys.push('name:'+norm(p.name));
 if(validAffiliate(p.link)){const u=new URL(p.link);keys.push('link:'+u.hostname+u.pathname.replace(/\/$/,'')+u.search)}
 return keys;
}
export function assessImport(rows,existing){
 const seen=new Set(existing.flatMap(duplicateKeys));
 let available=Math.max(0,MAX_PRODUCTS-existing.length);
 return rows.map(r=>{
  const errors=productErrors(r.product),keys=duplicateKeys(r.product),duplicate=keys.some(k=>seen.has(k));
  if(duplicate)return {...r,status:'duplicate',errors:['Possível duplicidade de nome ou link']};
  if(errors.length)return {...r,status:'invalid',errors};
  if(r.selected===false)return {...r,status:'ready',errors:[]};
  if(available<=0)return {...r,status:'limit',errors:['Catálogo atingiu o limite de 100 produtos']};
  available--;keys.forEach(k=>seen.add(k));
  return {...r,status:'ready',errors:[]};
 });
}
