import assert from 'node:assert/strict';
import test from 'node:test';
import { editorialRoute } from '../lib/editorial-route.js';
import {linkContext,linkHref,preferredLinkSelection,reviewHref,publicationHref,fixLabel} from '../assets/editorial-paths.js';
import {onRequestGet as studio} from '../functions/admin/criativos.js';
import {onRequestGet as reviews} from '../functions/admin/revisoes.js';
import {onRequestGet as sala} from '../functions/admin/publicacao.js';
import {onRequestGet as marketing} from '../functions/admin/marketing.js';
const preview='https://feature-control-theme.meccartplace.pages.dev',production='https://meccartplace.pages.dev';
const campaign='c-'+'a'.repeat(24),id='og-'+'b'.repeat(32),product='redmi-buds-6-play';
test('as etapas do fluxo abrem âncoras reais e só no Preview',async()=>{
 for(const [handler,anchor] of [[studio,'direcao-maya'],[reviews,'propostas'],[sala,'decisoes-publicacao'],[marketing,'links-afiliado']]){
  const html=await handler({request:new Request(preview)}).text();
  assert.match(html,new RegExp('id="'+anchor+'"'));
  assert.equal((html.match(/aria-current="step"/g)||[]).length,1);
  assert.match(html,/Etapas de publicação/);
  assert.doesNotMatch(await handler({request:new Request(production)}).text(),/Etapas de publicação/);
 }
 assert.match(editorialRoute('studio'),/\/admin\/revisoes\?area=marketing#propostas/);
 assert.match(editorialRoute('links'),/Conferência do link/);
});
test('uma volta preserva campanha, produto, versão e parceiro sem destino externo',()=>{
 const ctx={campaign,product,review:id,partner:'shopee'};
 const url=new URL(linkHref(ctx),preview);
 assert.deepEqual(linkContext(url.search),ctx);
 assert.equal(url.hash,'#links-afiliado');
 assert.equal(new URL(linkHref({...ctx,register:true}),preview).hash,'#links-shopee');
 const ml=new Set(['catalog:'+product]);
 assert.equal(preferredLinkSelection(ctx,ml),'');
 assert.equal(preferredLinkSelection({...ctx,partner:'mercadolivre'},ml),'catalog:'+product);
 assert.equal(preferredLinkSelection(ctx,new Set([...ml,'shopee:'+campaign])),'shopee:'+campaign);
 assert.equal(publicationHref(id),'/admin/publicacao?revisao='+id+'#decisoes-publicacao');
 assert.equal(reviewHref(id,{fromPublication:true}),'/admin/revisoes?id='+id+'&origem=publicacao#propostas');
 assert.equal(fixLabel('https://malicioso.example/admin/marketing#links-shopee',preview),'');
 assert.equal(fixLabel('/admin/marketing#links-shopee',preview),'Registrar link na Shopee');
 assert.equal(publicationHref('//malicioso.example'),'/admin/publicacao#decisoes-publicacao');
});
