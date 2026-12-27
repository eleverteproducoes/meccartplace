// Selection manually published in official channels on 26–27 Dec 2026.
export const publishedProducts = Object.freeze([
 {id:'p-80593129784501047200',slug:'samsung-windfree',name:'Samsung WindFree AI Pro 12.000 BTU',category:'Climatização',description:'Split Inverter, 220 V somente frio, Wi-Fi e modo WindFree. Confira a compatibilidade da instalação.',link:'https://meli.la/1U7jKsB'},
 {id:'redmi-buds-6-play',slug:'redmi-buds-6-play',name:'Redmi Buds 6 Play preto',category:'Eletrônicos',description:'Fones Bluetooth 5.4 leves, com até 36 horas de bateria incluindo o estojo, conforme o fabricante.',link:'https://meli.la/2sUpm2o'},
 {id:'apple-usb-c-20w',slug:'apple-usbc-20w',name:'Adaptador Apple USB-C 20 W',category:'Acessórios para celular',description:'Fonte de energia de 20 W para aparelhos compatíveis; cabo vendido separadamente.',link:'https://meli.la/2YYDww2'}
].map(p=>Object.freeze({...p,image:'/assets/product-pages/'+p.slug+'.jpg',visible:true})));
export const publishedImagePath = value=>typeof value==='string'&&publishedProducts.some(p=>p.image===value);
export const publishedDetailPath = link=>{const p=publishedProducts.find(p=>p.link===link);return p?'/produto/'+p.slug:null};
export function alignPublishedCatalog(site){
 const chosen=new Set();
 const published=publishedProducts.map(({slug,...p})=>{
   const match=site.products.find(x=>x.link===p.link)||site.products.find(x=>x.id===p.id);
   if(match)chosen.add(match.id);
   return {...p,id:match?.id||p.id};
 });
 const hidden=site.products.filter(p=>!chosen.has(p.id)).map(p=>({...p,visible:false}));
 return {...site,products:[...published,...hidden]};
}
