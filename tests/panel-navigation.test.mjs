import { canonicalAdminHref,workspaceView,adminWorkspaces,workspaceHref } from '../assets/admin-route-model.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {adminModules,previewNavigation,previewModule,previewQuickActions,PANEL_PREVIEW,panelIntent,previewOnlyRoutes} from '../assets/panel-navigation-model.js';
const handlers=await Promise.all([...new Set([...Object.keys(adminModules),...Object.keys(adminWorkspaces)])].map(async path=>[path,(await import('../functions/admin/'+(path.slice(7)||'index')+'.js')).onRequestGet]));
const pages=new Map();
for(const [path,render] of handlers){
 const response=await render({request:new Request(PANEL_PREVIEW+path),env:{}});
 pages.set(path,await response.text());
}
const title=(n)=>n.replace(/&amp;/g,'&');
const anchorExists=(html,id)=>(html.match(new RegExp('\\bid="'+id+'"','g'))||[]).length===1;
test('cobertura de todas as páginas HTML do painel, exceto login e iframe auxiliar',()=>{
 const actual=readdirSync('functions/admin').filter(f=>f.endsWith('.js')&&!['_middleware.js','social-profile-embed.js'].includes(f)&&
   /<!doctype html|<html lang/.test(readFileSync('functions/admin/'+f,'utf8')))
  .map(f=>f==='index.js'?'/admin':'/admin/'+f.slice(0,-3)).sort();
 assert.deepEqual(Object.keys(adminModules).sort(),actual);
 for(const [path,html] of pages){
  assert.match(html,/panel-ux\.js/,path);assert.match(html,/<main\b/,path);
 }
 const studio=pages.get('/admin/editor');
 const preview=pages.get('/admin/publicacao');
 const flow=pages.get('/admin/marketing');
 assert.match(studio,/id="publish"[^>]*type="submit"/);
 assert.match(preview,/id="canais-publicacao"/);
 assert.doesNotMatch(preview,/id="pub-meta-check"/);
 assert.match(pages.get('/admin/conexoes'),/id="pub-meta-check"/);
 assert.match(flow,/id="release-publication-next"/);
});
test('todas as abas e os destinos estáticos internos levam a páginas e âncoras existentes',()=>{
 for(const [path,{steps,tabs}]of Object.entries(adminModules)){
   const html=pages.get(path);
   for(const [id]of tabs){
    assert.ok(anchorExists(html,id),path+'#'+id);
    assert.ok(html.includes('href="#'+id+'"'),path+'#'+id+' sem botão');
   }
   // Detect a new tab forgotten in the search index.
   const rendered=[...html.matchAll(/<nav[^>]*(?:data-workspace-nav|studio-tabs)[^>]*>([\s\S]*?)<\/nav>/g)]
    .flatMap(x=>[...x[1].matchAll(/href="#([^"]+)"/g)].map(x=>x[1])).sort();
   assert.deepEqual(rendered,tabs.map(t=>t[0]).sort(),path);
   const actions=[...steps.map(s=>s[1]),...[...html.matchAll(/\bhref="([^"]+)"/g)].map(m=>title(m[1]))];
   for(const value of actions){
    if(!value.startsWith('#')&&!value.startsWith('/admin'))continue;
    const dest=new URL(value,PANEL_PREVIEW+path),target=pages.get(dest.pathname);
    if(target&&dest.hash)if(dest.searchParams.has('aba')&&Object.hasOwn(adminWorkspaces,dest.pathname))continue;
    else assert.ok(anchorExists(target,dest.hash.slice(1)),path+' -> '+value);
   }
 }
});
test('as áreas que só existem no Preview não são expostas na produção',async()=>{
 const prod='https://meccartplace.pages.dev';
 for(const [path,render] of handlers){
  if(!previewOnlyRoutes.has(path))continue;
  const r=await render({request:new Request(prod+path),env:{}});
  assert.equal(r.status,404,path);
 }
});
test('consultar, editar, decidir e excluir recebem tratamento distinto sem alterar o botão',()=>{
 for(const [label,expected] of [
  ['Conferir link de afiliado','read'],['Salvar rascunho','write'],['Confirmar link','decision'],['Aprovar para vitrine Preview','decision'],
  ['Encerrar rascunho','critical'],['✓ Autorizar foto para revisão','decision'],['⚠ Excluir campanha','critical'],
  ['Simular publicação','read'],['Limpar seleção','read'],['Restaurar exemplo deste cenário','read'],['Descartar rascunho','critical'],
  ['Atualizar preço do anúncio','write'],['Sincronizar cotações','write'],
 ]) assert.equal(panelIntent({label}),expected,label);
 assert.equal(panelIntent({label:'Importar produtos',navigation:true}),'navigate');
 assert.equal(panelIntent({label:'Selecionar aba ativa',filter:true}),'');
 assert.equal(panelIntent({label:'',classes:['btn-outline-danger']}),'critical');
});

test('Preview menu has five groups, thirteen visible destinations and a single owner per route',async()=>{
 assert.deepEqual(previewNavigation.map(([g])=>g),['Operação Diária','Catálogo e Ofertas','Conteúdo e Redes','Estratégia e IA','Sistema']);
 const links=previewNavigation.flatMap(([,entries])=>entries.map(([href])=>href));
 assert.equal(new Set(links).size,13);
 const targets=async href=>{
  const dest=new URL(href,PANEL_PREVIEW);
  const render=handlers.find(([p])=>p===dest.pathname)?.[1];
  assert.ok(render,href);
  return (await render({request:new Request(dest),env:{}})).text();
 };
 for(const href of links){
  const dest=new URL(href,PANEL_PREVIEW),html=await targets(href);
  if(dest.hash)assert.ok(anchorExists(html,dest.hash.slice(1)),href);
 }
 for(const [route,model] of Object.entries(adminModules)){
  assert.ok(links.includes(previewModule(route)),route);
  for(const [id] of model.tabs)assert.ok(links.includes(previewModule(route,'#'+id)),route+'#'+id);
 }
 assert.ok(links.includes(previewModule('/admin/erp','#erp-decisions-tab')));
 for(const {key,href} of previewQuickActions){
  const dest=new URL(href,PANEL_PREVIEW),html=await targets(href);
  assert.ok(anchorExists(html,dest.hash.slice(1)),href);
  assert.ok(pages.get('/admin').includes('href="'+href+'" data-quick-action="'+key+'"'),key);
 }
});
test('canonical views retain legacy context and expose only the selected workflow',async()=>{
 assert.equal(canonicalAdminHref('/admin/marketing?campanha=c-a&produto=test&revisao=og-a#links-afiliado'),
  '/admin/publicacao?campanha=c-a&produto=test&revisao=og-a&aba=campanhas#links-afiliado');
 assert.equal(canonicalAdminHref('/admin/revisoes?id=og-a&view=precheck#propostas'),'/admin/aprovacoes?id=og-a&view=precheck#propostas');
 assert.equal(canonicalAdminHref('/admin/erp#erp-decisions-tab'),'/admin/aprovacoes?aba=erp#erp-decisions-tab');
 assert.equal(canonicalAdminHref('/admin/sala#presidencia'),'/admin/equipe?aba=conselho#presidencia');
 assert.equal(canonicalAdminHref('/admin/sala#fila-de-decisoes'),'/admin/aprovacoes?aba=conselho#fila-de-decisoes');
 for(const resource of ['/admin/erp-data','/admin/team-data?scope=reviews','/admin/editor#painel','/admin/oauth/callback?x=1','https://example.com/admin/marketing'])
  assert.equal(canonicalAdminHref(resource),resource);
 const unique=(html,id)=>assert.ok(anchorExists(html,id),id);
 for(const [path,entries] of Object.entries(adminWorkspaces)){
  const render=handlers.find(([p])=>p===path)[1];
  for(const [key,,,anchor] of entries){
   const href=workspaceHref(path,key),url=new URL(PANEL_PREVIEW+href);
   assert.equal(workspaceView(url)[0],key);
   const res=await render({request:new Request(url),env:{}});
   assert.equal(res.status,200,href);
   const html=await res.text();
   unique(html,'mc-module-views');
   if(anchor)unique(html,anchor);
   assert.equal((html.match(/<main\b/g)||[]).length,1,href);
   if(path==='/admin/aprovacoes') {
    assert.doesNotMatch(html,/id="erp-cycle"/,href);
    if(key==='erp')assert.doesNotMatch(html,/id="erp-prod"|id="erp-tasks"|id="review-list"/);
    if(key==='conselho')unique(html,'ceo-pendencias');
   }
  }
 }
 assert.doesNotMatch(pages.get('/admin/erp'),/id="erp-decisions"/);
});
test('command actions are not rendered by the production page',async()=>{
 const handler=handlers.find(([path])=>path==='/admin')[1];
 const result=await handler({request:new Request('https://meccartplace.pages.dev/admin')});
 assert.doesNotMatch(await result.text(),/id="command-quick"/);
});
