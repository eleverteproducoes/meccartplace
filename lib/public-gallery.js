const webHosts=new Set(['meli.la','www.mercadolivre.com.br','mercadolivre.com.br','produto.mercadolivre.com.br','click1.mercadolivre.com.br']);
const imageHosts=new Set(['http2.mlstatic.com','http2.mlstatic.com.br']);
const textTokens=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/eau de parfum/g,'edp').replace(/(\d)\s+(ml|w)\b/g,'$1$2').match(/[a-z0-9]+/g)||[];
const genericWords=new Set(['de','do','da','para','com','a','o','e','adaptador','energia','perfume','fone','ouvido','bluetooth']);

function approvedUrl(value,hosts,base) {
 try {
  const url=new URL(value,base);
  return url.protocol==='https:'&&hosts.has(url.hostname)&&!url.username&&!url.password&&!url.port?url:null;
 }catch{return null}
}

function namedProduct(row,product) {
 if(!row||!['Product','https://schema.org/Product','http://schema.org/Product'].some(type=>[row['@type']].flat().includes(type)))return false;
 const name=textTokens(row.name+' '+(typeof row.brand==='string'?row.brand:row.brand?.name||''));
 const expected=textTokens(product.name).filter(token=>!genericWords.has(token));
 return expected.length>=2&&expected.every(token=>name.includes(token))&&!name.some(token=>['kit','combo','miniatura','similar','decant'].includes(token)&&!expected.includes(token));
}

export function publicProductPhotos(html,product) {
 const products=[];
 for(const match of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)){
  try{
   const data=JSON.parse(match[1]);
   for(const entry of [data].flat())products.push(...(Array.isArray(entry?.['@graph'])?entry['@graph']:[entry]));
  }catch{}
 }
 const matches=products.filter(row=>namedProduct(row,product));
 if(matches.length!==1)return [];
 return [...new Set([matches[0].image].flat().map(image=>approvedUrl(typeof image==='string'?image:image?.contentUrl||image?.url,imageHosts)?.href).filter(Boolean))].slice(0,8);
}

async function publicPage(link,deadline) {
 let url=approvedUrl(link,webHosts);
 for(let redirects=0;url&&redirects<=4;redirects++){
  const result=await fetch(url.href,{redirect:'manual',signal:deadline,headers:{Accept:'text/html'}});
  if([301,302,303,307,308].includes(result.status)){
   const next=result.headers.get('Location');
   url=next?approvedUrl(next,webHosts,url):null;
   continue;
  }
  if(!result.ok||!result.headers.get('Content-Type')?.includes('text/html'))return null;
  const reader=result.body?.getReader();
  if(!reader)return null;
  const decoder=new TextDecoder();
  let html='',bytes=0;
  try{
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    bytes+=value.length;
    if(bytes>1500000)break;
    html+=decoder.decode(value,{stream:true});
   }
  }finally{await reader.cancel().catch(()=>{})}
  return {html,url};
 }
 return null;
}

export async function searchPublicGallery(product) {
 try{
  const deadline=AbortSignal.timeout(10000);
  const initial=await publicPage(product.link,deadline);
  if(!initial)return [];
  if(!initial.url.pathname.startsWith('/social/'))return publicProductPhotos(initial.html,product);
  const links=[...initial.html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)]
   .filter(match=>/^ir para produto$/i.test(match[2].replace(/<[^>]+>/g,'').trim()))
   .map(match=>approvedUrl(match[1].replaceAll('&amp;','&'),webHosts,initial.url))
   .filter(url=>url&&(url.hostname==='produto.mercadolivre.com.br'||/\/p\/MLB\d+/i.test(url.pathname)));
  const unique=[...new Set(links.map(url=>url.href))];
  if(unique.length!==1)return [];
  const listing=await publicPage(unique[0],deadline);
  return listing&&!listing.url.pathname.startsWith('/social/')?publicProductPhotos(listing.html,product):[];
 }catch{return []}
}
