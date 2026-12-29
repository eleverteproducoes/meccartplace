// One short-lived, tab-local read for legacy Preview dashboards.
// Never intercept global fetch or store responses in localStorage/CacheStorage.
const PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
export function makeOperatorReader(fetcher=fetch,clock=()=>Date.now(),ttl=2000){
 let active=null;
 return async function read({force=false}={}){
  const now=clock();
  if(active&&(active.pending||!force&&now-active.at<ttl))return active.promise;
  const entry={pending:true,at:now,promise:null};
  entry.promise=Promise.resolve().then(async()=>{
   const r=await fetcher('/admin/operator-data',{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error('Resumo indisponível.');
   const value=await r.json();if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Resumo inválido.');
   entry.at=clock();entry.pending=false;return value;
  }).catch(err=>{if(active===entry)active=null;throw err;});
  active=entry;return entry.promise;
 };
}
const reader=makeOperatorReader();
export function operatorSnapshot(options){
 if(typeof location==='undefined'||location.origin!==PREVIEW)return Promise.reject(Error('Leitura compartilhada somente Preview.'));
 return reader(options);
}
