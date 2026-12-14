// No CacheStorage, no database, no offline mutation queue.
const preview='https://feature-control-theme.meccartplace.pages.dev';
const offline=`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sem conexão | MECCARTPLACE</title>
<style>body{font:1rem system-ui;margin:0;background:#121824;color:#f5f1e8;min-height:100vh;display:grid;place-items:center}main{margin:20px;max-width:36ch;padding:28px;border:1px solid #444d5c;border-radius:18px}a{color:#f4d48c;font-weight:700}p{line-height:1.65}</style>
<main><small>MECCARTPLACE ADMIN · PREVIEW</small><h1>Sem conexão com o painel</h1>
<p>Volte a se conectar para acessar os dados atuais. Nenhuma ação foi guardada para envio depois.</p>
<a href="/admin/aplicativo">Tentar novamente</a></main></html>`;
if(self.location.origin===preview){
 self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
 self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
 self.addEventListener('fetch',event=>{
  const r=event.request,u=new URL(r.url);
  if(r.method!=='GET'||r.mode!=='navigate'||u.origin!==preview||
    !(u.pathname==='/admin'||u.pathname.startsWith('/admin/'))||
    ['/admin/login','/admin/logout','/admin/oauth/callback'].includes(u.pathname))return;
  event.respondWith(fetch(r,{cache:'no-store'}).catch(()=>new Response(offline,{status:503,headers:{
   'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow',
   'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  }})));
 });
}
