export const DEFAULT_ORDER='catalog,featured,how,about';
const ids={catalog:'categorias',featured:'destaques',how:'como-funciona',about:'sobre'};
export function validOrder(value){
 if(typeof value!=='string')return false;
 const keys=value.split(',');
 return keys.length===4&&new Set(keys).size===4&&keys.every(k=>Object.hasOwn(ids,k));
}
// Match only the fixed, repository-owned HTML template, before adding any user content.
export function reorderMain(template,order){
 if(!validOrder(order))return template;
 const main=/<main id="conteudo">([\s\S]*?)<\/main>/.exec(template);
 if(!main)return template;
 const parts={};
 for(const [key,id] of Object.entries(ids)){
  const pattern=new RegExp('<section\\b[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/section>');
  const match=pattern.exec(main[1]);if(!match)return template;parts[key]=match[0];
 }
 let remaining=main[1];for(const part of Object.values(parts))remaining=remaining.replace(part,'');
 if(remaining.trim())return template;
 return template.replace(main[0],'<main id="conteudo">\n'+order.split(',').map(k=>parts[k]).join('\n')+'\n</main>');
}