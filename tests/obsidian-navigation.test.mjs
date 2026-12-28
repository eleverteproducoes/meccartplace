import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=readFileSync(new URL('../assets/obsidian-init.js',import.meta.url),'utf8');
const preview='https://feature-control-theme.meccartplace.pages.dev';
function run(href){
 const classes=[];let redirect='';
 const url=new URL(href);
 const location={href,origin:url.origin,hostname:url.hostname,replace:value=>{redirect=value;}};
 runInNewContext(script,{URL,location,document:{documentElement:{classList:{add:c=>classes.push(c)}}}});
 return {classes,redirect};
}
for(const [old,path,hash] of [
 ['/admin/vitrine-criativos','/admin/criativos','previa-vitrine'],
 ['/admin/previews-redes','/admin/publicacao','previa-redes'],
 ['/admin/instagram-feed-preview','/admin/publicacao','previa-instagram']
]){
 test('preserva parâmetros e âncora de '+old,()=>{
  const result=run(preview+old+'?revisao=abc&canal=facebook#material');
  const dest=new URL(result.redirect);
  assert.equal(dest.pathname,path);assert.equal(dest.hash,'#'+hash);
  assert.equal(dest.searchParams.get('revisao'),'abc');
  assert.equal(dest.searchParams.get('canal'),'facebook');
  assert.equal(dest.searchParams.get('surfaceAnchor'),'material');
  assert.deepEqual(result.classes,['obs-theme']);
 });
 test('mantém superfície original disponível '+old,()=>{
  assert.equal(run(preview+old+'?__surface=1').redirect,'');
 });
}
test('produção e hosts externos permanecem intactos',()=>{
 for(const origin of ['https://meccartplace.pages.dev','https://example.com']){
  assert.deepEqual(run(origin+'/admin/previews-redes'),{classes:[],redirect:''});
 }
});
