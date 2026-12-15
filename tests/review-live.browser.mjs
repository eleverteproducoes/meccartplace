import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {REVIEW_PREVIEW} from '../lib/review-dedupe.js';
import {onRequestGet} from '../functions/admin/revisoes.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const path='/admin/revisoes';
try{
 const page=await browser.newPage({viewport:{width:390,height:840}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const card={id:'test-verified',title:'Redmi de teste',kind:'campaign_draft',author_id:'copywriter',created_at:Date.now(),
  status:'awaiting_review',payload:{productId:'redmi',caption:'Texto do criativo'},votes:{},reviewFingerprint:'fp',
  preview:{impact:'marketing',result:{label:'Aguarda revisão'},revision:1,changes:[],alerts:[],path:['Marketing'],editorUrl:'/admin/marketing'}};
 let verified=false,posted=[];
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==REVIEW_PREVIEW)return route.abort();
  if(p==='/admin/aprovacoes')return route.fulfill({contentType:'text/html',body:await approvals({request:new Request(u)}).text()});
  if(p===path)return route.fulfill({contentType:'text/html',body:await onRequestGet({request:new Request(u)}).text()});
  if(p==='/admin/team-data')return route.fulfill({json:{alerts:[],...(verified?{items:[{...card,actionable:true,
   liveEvidence:{ready:true,handle:'proof',checks:[{checkedAt:Date.now(),title:card.title,price:'R$ 159,90',listing:'https://produto.mercadolivre.com.br/MLB-123456789'}]}}],held:[]}
    :{items:[],held:[{...card,actionable:false,liveEvidence:{ready:false,reason:'Sem cotação disponível.',checks:[]}}]})}});
  if(p==='/admin/review-data'&&req.method()==='POST'){
   const data=req.postDataJSON();posted.push(data);
   assert.equal(data.action,'verify_live');
   verified=true;return route.fulfill({json:{ok:true,evidence:{ready:true}}});
  }
  if(p.startsWith('/assets/')&&existsSync('.'+p)){
   const type=p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'application/octet-stream';
   return route.fulfill({contentType:type,body:readFileSync('.'+p)});
  }
  return route.fulfill({status:404,body:'Not found'});
 });
 await page.goto(REVIEW_PREVIEW+path+'?id='+card.id+'#propostas');
 await page.getByRole('heading',{name:'Fora da fila de aprovação'}).waitFor();
 assert.equal(await page.getByRole('button',{name:/Aprovar/}).count(),0);
 assert.equal(await page.getByRole('button',{name:/Pré-conferência/}).getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'Conferir agora'}).click();
 await page.getByRole('button',{name:'Aprovar para vitrine Preview'}).waitFor();
 const details=page.locator('#review-detail .review-extra');
 assert.equal(await details.getAttribute('open'),null);
 await details.locator('summary').first().click();
 await page.getByRole('heading',{name:'Conferido na fonte oficial'}).waitFor();
 await page.locator('#review-detail .review-actions').getByText('Mais opções',{exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Aprovar só o rascunho'}).isEnabled(),true);
 assert.equal(await page.getByRole('button',{name:'Pendentes',exact:true}).getAttribute('aria-pressed'),'true');
 assert.deepEqual(posted,[{action:'verify_live',id:card.id,reviewFingerprint:'fp'}]);
 assert.deepEqual(errors,[]);
 console.log('Revisões: mobile abre rascunho bloqueado, confere e libera botão só na aba Pendentes.');
} finally { await browser.close(); }
