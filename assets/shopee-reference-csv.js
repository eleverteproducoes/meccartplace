// File is streamed locally; signed download URLs and full CSVs never reach the app.
export async function scanShopeeCsv(file, listing, onProgress=()=>{}) {
 const result=await scanShopeeCatalog(file,[listing],onProgress);
 return {reference:result.references.get(listing)||null,rows:result.rows};
}
export async function scanShopeeCatalog(file,listings,onProgress=()=>{}){
 const targets=new Map(listings.map(url=>[url.split('/').at(-1),url]));
 if(!targets.size||[...targets.keys()].some(x=>!/^[1-9]\d{0,19}$/.test(x))||!file.size||file.size>260000000)throw Error('Selecione um CSV de até 260 MB.');
 const reader=file.stream().pipeThrough(new TextDecoderStream('utf-8',{fatal:true})).getReader();
 let header=null, offsets=null, row=[], cell='', state=0, rows=0;
 const references=new Map();
 const endCell=()=>{row.push(cell); cell=''; state=0;if(row.length>64)throw Error('CSV inválido.');};
 function endRow(){
  endCell();
  if(row.length===1&&!row[0]){row=[];return;}
  if(!header){
   header=row; offsets=['itemid','product_link','title','shop_name','model_names','image_link','image_link_3'].map(c=>header.indexOf(c));
   if(offsets.slice(0,6).includes(-1)||new Set(header).size!==header.length)throw Error('Use o Feed 2 oficial, com vendedor e variantes.');
  } else {
   if(row.length!==header.length)throw Error('Estrutura do CSV inválida.');
   rows++;
   const listing=targets.get(row[offsets[0]]);
   if(listing) {
    const [itemId,source,title,seller,models,primary,secondary]=offsets.map(i=>row[i]||'');
    if(references.has(listing))throw Error('Anúncio duplicado no arquivo; confirme no portal.');
    references.set(listing,{itemId,source,title,seller,models,images:[...new Set([primary,secondary].filter(Boolean))]});
   }
  }
  row=[];
 }
 let skipLF=false, size=0;
 try{
  for(;;){
   const {done,value}=await reader.read(); if(done)break;
   size+=value.length;
   for(const c of value){
    if(skipLF){skipLF=false;if(c==='\n')continue;}
    if(state===1){if(c==='"')state=2;else cell+=c;}
    else if(state===2&&c==='"'){cell+='"';state=1;}
    else if(c===',')endCell();
    else if(c==='\r'||c==='\n'){endRow();skipLF=c==='\r';}
    else if(c==='"'&&state===0&&!cell)state=1;
    else {if(state===2||c==='"')throw Error('Aspas inválidas no CSV.');cell+=c;}
    if(cell.length>4000000)throw Error('Campo de CSV acima do limite.');
   }
   onProgress(size,rows);
  }
  if(state===1)throw Error('CSV incompleto.');
  if(cell||row.length)endRow();
  if(!header)throw Error('CSV vazio.');
  return {references,rows};
 }finally{await reader.cancel().catch(()=>{});}
}
