import { PANEL_PREVIEW } from '../assets/panel-navigation-model.js';
import { adminWorkspaces,workspaceHref,workspaceView } from '../assets/admin-route-model.js';
import { sidebar,workspaceLinks } from './admin-shell.js';

export const isAdminPreview=context=>Boolean(context?.request&&new URL(context.request.url).origin===PANEL_PREVIEW);
const escapeAttr=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');

export function renderAdminWorkspace(context,path,renderers,production=null){
 if(!isAdminPreview(context))return production?production(context):new Response(null,{status:404});
 const url=new URL(context.request.url);
 const view=workspaceView(new URL(path+url.search,url.origin));
 if(!view||!Object.hasOwn(renderers,view[0]))return new Response(null,{status:404});
 const decorate=response=>{
  if(!response.ok||!response.headers.get('Content-Type')?.includes('text/html'))return response;
  const links=adminWorkspaces[path].map(([key,label])=>{
   const active=key===view[0];
   const href=workspaceHref(path,key,active?{search:url.search}:{});
   return '<a class="btn btn-outline-secondary" href="'+escapeAttr(href)+'"'+
    (active?' aria-current="page"':'')+'>'+label+'</a>';
  }).join('');
  const nav='<nav id="mc-module-views" class="mc-module-views" aria-label="Seções do módulo">'+links+'</nav>';
  // Mount exactly one existing view, retaining its scripts, form IDs, and local tab behavior.
  const body=new ReadableStream({async start(stream){
   try{
    const source=await response.text();
    const themed=['/admin/aprovacoes','/admin/publicacao'].includes(path)
     ?source.replace('</head>','<link rel="stylesheet" href="/assets/admin-routine.css"></head>'):source;
    const html=themed.replace(/<main\b[^>]*>/i,tag=>tag.slice(0,-1)+' data-admin-view="'+escapeAttr(view[2])+'">'+nav);
    stream.enqueue(new TextEncoder().encode(html));stream.close();
   }catch(error){stream.error(error);}
  }});
  const headers=new Headers(response.headers);
  headers.set('Cache-Control','no-store');
  headers.delete('Content-Length');
  return new Response(body,{status:response.status,headers});
 };
 const result=renderers[view[0]](context);
 return typeof result?.then==='function'?result.then(decorate):decorate(result);
}

export function adminPanelPage({active,title,description,assets='',tabs=[],content}){
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script>${assets}</head>
<body>${sidebar(active)}<main id="admin-content" tabindex="-1">
<header class="page-header"><div><h1>${title}</h1><p>${description}</p></div></header>
${tabs.length?workspaceLinks(tabs):''}<div data-panel-standalone hidden></div>${content}</main></body></html>`,
 {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
