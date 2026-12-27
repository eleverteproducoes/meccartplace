import {DatabaseSync} from 'node:sqlite';
function db(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 class St{constructor(q,args=[]){this.q=q;this.args=args}bind(...args){return new St(this.q,args)}async first(){return sql.prepare(this.q).get(...this.args)??null}async all(){return {results:sql.prepare(this.q).all(...this.args)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}}
 return {prepare:q=>new St(q),sql, async batch(stmts){sql.exec("BEGIN");try{const out=stmts.map(s=>{return /^\s*SELECT\b/i.test(s.q)?{results:sql.prepare(s.q).all(...s.args)}:{meta:{changes:Number(sql.prepare(s.q).run(...s.args).changes)}}});sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}},close(){sql.close()}};
}

import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
// Uso e requisitos em WORKER-V4.md
globalThis.fetch=async()=>{ throw Error('Rede externa bloqueada'); };
const candidate=readFileSync(process.argv[3],'utf8');
assert.equal(createHash('sha256').update(candidate).digest('hex'),'7e9c7a76fe275f4b6d9627c76a804e12a075e9cdc550a1fee07efe1cf1922b65');
const source=readFileSync(process.argv[2],'utf8');
assert.equal(createHash('sha256').update(source).digest('hex'),'5184e8e9220308f1b7eee9f3b370a3b1ecdd5e833b21100b81459deb82f88afe');
const load=code=>import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {default:baseline}=await load(source);
const {default:worker}=await load(candidate);
// Uma segunda instância expõe as rotinas internas exclusivamente para ensaios unitários.
const old=await load(source+'\nexport {priceStatements,ensureErp,readSite,applyApprovedProposals,ensureMedia,readStoreAutopilot};');
const local=path=>import(pathToFileURL(resolve(path)).href);
const {readRadarMap}=await local('lib/radar.js');
const {onRequestPost:sync}=await local('functions/api/sync-prices.js');
const {readSite}=await local('lib/site.js');
const {ensureJobs}=await local('lib/jobs.js');
const {ensureTeam}=await local('lib/ai-team.js');
const {recordPrice}=await local('lib/offer-history.js');
const migration=readFileSync('infra/production-erp-price-review.sql','utf8');
globalThis.fetch=async()=>{throw Error('offline')};
async function setup(t) {
 const d=db();t.after(()=>d.close());
 await ensureTeam(d);await old.ensureErp(d);await ensureJobs(d);await old.readStoreAutopilot(d);
 d.sql.exec(migration);
 d.sql.exec('UPDATE job_rules SET enabled=0;UPDATE ai_agents SET enabled=0');
 return d;
}
async function scheduled(d,vars={},runner=worker) {
 const tasks=[];
 await runner.scheduled({}, {TRAFFIC_DB:d,...vars}, {waitUntil:p=>tasks.push(p)});
 await Promise.all(tasks);return tasks.length;
}
test('Candidato: handler agendado, bindings atuais, cron sem equipe e ERP',async t=>{
 const d=await setup(t);
 assert.equal(await scheduled(d),1);
 assert.ok(d.sql.prepare('select checked from job_heartbeat').get().checked>0);
});
test('Candidato: cron de Sofia preserva reviewed mesmo se AI_TEAM_SCHEDULED=1',async t=>{
 const d=await setup(t),site=await readSite(d);
 d.sql.exec("UPDATE ai_agents SET enabled=1 WHERE id='siteeditor'");
 d.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES('x',1,'siteeditor','update_image','x',?,'reviewed')").run(JSON.stringify({target:'banner',imageUrl:site.fields.featuredImage}));
 assert.equal(await scheduled(d,{AI_TEAM_SCHEDULED:'1',GEMINI_API_KEY:'dummy'}),3);
 assert.equal(candidate.includes("applyApprovedProposals"),false);
 assert.equal(d.sql.prepare("SELECT status FROM ai_proposals WHERE id='x'").get().status,'reviewed');
 assert.deepEqual(await readSite(d),site);
});
test('Candidato e coletor Pages: mesmo preço e preço novo não renovam aprovação nem radar',async t=>{
 const d=await setup(t),site=await readSite(d),p=site.products.find(item=>item.visible && item.link && item.image),now=Date.now();
 const price=17490;
 await d.batch(old.priceStatements(d,p,price,'manual','erp-manual',now-5000));
 const before=await readRadarMap(d,site.products,now);
 assert.equal(before[p.id].amount,price);
 for(const amount of [price,price+100]){
  await d.batch(old.priceStatements(d,p,amount,'mercadolivre','erp-orchestrator',Date.now()));
  const resp=await sync({env:{TRAFFIC_DB:d,SYNC_PRICE_KEY:'test'},request:new Request('https://example.invalid/api/sync-prices',{method:'POST',headers:{'x-sync-key':'test'},body:JSON.stringify({items:[{id:p.id,link:p.link,amount}]})})});
  assert.equal(resp.status,200);
 }
 assert.equal(d.sql.prepare("SELECT COUNT(*) n FROM decision_logs l JOIN offer_price_sources s ON l.id=s.observation_id WHERE l.outcome_status='pending' AND s.reference_url=''").get().n,4);
 const radar=await readRadarMap(d,site.products,Date.now());
 assert.equal(radar[p.id].checked,now-5000);
 assert.equal(radar[p.id].amount,price);
});
for(const kind of ["update_image","add_gallery_images"]) for(const runner of [baseline,worker]) for(const [flag,key] of [[0,true],[1,false],[1,true]])test((runner===worker?'Candidato':'Original')+' '+kind+' | equipe ligada, auto_approve_low_risk='+flag+', credencial fictícia='+key,async t=>{
 const d=await setup(t),site=await old.readSite(d);
 const p=site.products.find(item=>item.visible && item.link && item.image);
 await old.ensureMedia(d);
 d.sql.exec("UPDATE ai_agents SET enabled=1 WHERE id='ceo';UPDATE store_autopilot_settings SET auto_approve_low_risk="+flag);
 d.sql.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').run('a'.repeat(64),'fixture',20,1,new Uint8Array(20));
 const votes=Object.fromEntries(['researcher','producthunter','priceintel','analyst','publisher'].map(id=>[id,{approve:true,reason:'ok'}]));
 const image='/media/'+'a'.repeat(64)+'.webp';
 d.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,votes_json,status,detail) VALUES('photo',1,'producthunter',?,'Teste',?,?,'awaiting_review','')").run(kind,JSON.stringify({productId:p.id,sourceLink:p.link,...(kind==='update_image'?{imageUrl:image}:{imageUrls:[image]})}),JSON.stringify(votes));
 d.sql.exec("INSERT INTO ai_executive_decisions VALUES('photo','support','ok','ok','{}',1)");
 await recordPrice(d,p,{id:crypto.randomUUID(),amount:12500});
 const vars={AI_TEAM_SCHEDULED:'1',...(key?{GEMINI_API_KEY:'dummy'}:{})};
 await scheduled(d,vars,runner);
 const status=d.sql.prepare("SELECT status FROM ai_proposals WHERE id='photo'").get().status;
 const applied=runner===baseline&&flag&&key;
 assert.equal(status,applied?'applied':'awaiting_review');
 assert.equal((await readSite(d)).revision,site.revision+Number(applied));
 assert.equal(d.sql.prepare('SELECT count(*) n FROM store_autopilot_actions').get().n,Number(applied));
 if(!applied)assert.deepEqual(await readSite(d),site);

});
test('Candidato: cron ERP com HTML fictício e aprovação anterior não libera o mesmo valor',async t=>{
 const d=await setup(t),site=await old.readSite(d);
 const p={...site.products.find(item=>item.visible && item.link && item.image),name:'Teste ERP',link:'https://meli.la/Ficticio123',visible:true};
 d.sql.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').run(JSON.stringify({fields:site.fields,products:[p]}));
 await d.batch(old.priceStatements(d,p,12500,'manual','erp-manual',Date.now()-7*3600000));
 d.sql.exec("UPDATE decision_logs SET created_at=datetime('now','-1 hour')");
 const listing={'@type':'Product',name:p.name,offers:{'@type':'Offer',priceCurrency:'BRL',price:'125.00',availability:'InStock'}};
 let calls=0;
 t.mock.method(globalThis,'fetch',async url=>{calls++;assert.equal(String(url),p.link);return new Response('<script type="application/ld+json">'+JSON.stringify(listing)+'</script>',{headers:{'Content-Type':'text/html'}})});
 assert.equal(await scheduled(d,{ERP_SCHEDULED:'1'}),2);
 assert.equal(calls,1);
 assert.equal(d.sql.prepare("SELECT count(*) n FROM offer_price_sources s JOIN decision_logs l ON l.id=s.observation_id WHERE s.note='erp-orchestrator' AND s.reference_url='' AND l.outcome_status='pending'").get().n,1);
});
test('Pacote sem aplicação de catálogo, emissão de autorização ou escrita de revisão',()=>{
 assert.match(source,/applyApprovedProposals/);
 assert.doesNotMatch(candidate,/applyApprovedProposals|catalogGrants?|consumeCatalogGrant|reviewAgentUpdate/);
 assert.doesNotMatch(candidate,/(?:insert(?: or ignore)? into|update|replace into|delete from)\s+site_versions/i);
 assert.match(candidate,/async function conveneCouncil\(/);
 assert.match(candidate,/await decideCatalog\(env, prop\)/);
 for (const name of ['scheduledErp','runErpCycle','priceStatements','tick','runInstagramAssist','recordCouncilVote','decideCatalog','publishGuideProposal','readStoreAutopilot']){
  const body=js=>{
   const i=js.indexOf('function '+name+'('),j=js.indexOf('__name('+name+',',i);
   assert.ok(i>=0&&j>i,name);return js.slice(i,j);
  };
  assert.equal(body(source),body(candidate),name);
 }
 assert.equal(source.slice(source.lastIndexOf('// index.js')),candidate.slice(candidate.lastIndexOf('// index.js')));
});

const enabled={AI_TEAM_SCHEDULED:'1',GEMINI_API_KEY:'dummy'};
test('Dois crons, cinco tipos de catálogo e estados reviewed, approved, awaiting_review, rejected e vetoed',async t=>{
 const d=await setup(t),site=await readSite(d);
 d.sql.exec("UPDATE ai_agents SET enabled=1 WHERE id IN ('siteeditor','ceo'); UPDATE store_autopilot_settings SET auto_approve_low_risk=1");
 for(const kind of ['update_image','add_gallery_images','create_product','update_product','update_seo']){
  for(const status of ['reviewed','approved','awaiting_review','rejected','vetoed']){
   const id=kind+status;
   d.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'producthunter',?,'Teste',?,?)")
     .run(id,kind,JSON.stringify({target:'banner',imageUrl:site.fields.featuredImage}),status);
   d.sql.prepare("INSERT INTO ai_executive_decisions VALUES(?,?, 'Teste','Teste','{}',1)").run(id,status==='vetoed'?'veto':status==='rejected'?'council_rejected':'support');
  }
 }
 const snapshot=()=>d.sql.prepare('SELECT id,status,payload_json FROM ai_proposals ORDER BY id').all();
 const before=snapshot();assert.equal(before.length,25);
 await Promise.all([scheduled(d,enabled),scheduled(d,enabled)]);
 assert.deepEqual(snapshot(),before);
 assert.deepEqual(await readSite(d),site);
 assert.equal(d.sql.prepare('SELECT COUNT(*) n FROM store_autopilot_actions').get().n,0);
});

for(const verdict of ['support','veto','pausado'])test('Conselho local com cinco votos simulados e parecer '+verdict+' sem aplicar',async t=>{
 const d=await setup(t),site=await readSite(d);
 d.sql.exec("UPDATE ai_agents SET enabled=1 WHERE id='siteeditor'; UPDATE store_autopilot_settings SET auto_approve_low_risk=1");
 if(verdict!=='pausado')d.sql.exec("UPDATE ai_agents SET enabled=1 WHERE id='ceo'");
 d.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES('vote',1,'siteeditor','update_image','Teste',?,'voting')")
  .run(JSON.stringify({target:'banner',imageUrl:site.fields.featuredImage}));
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const instruction=JSON.parse(options.body).systemInstruction.parts[0].text;
  const answer=instruction.includes('três pareceres')?{advisers:{siteeditor:'OK',copywriter:'OK',partnerhunter:'OK'}}:
   instruction.includes('cadeira de CEO')?{verdict,rationale:'Resultado fictício',lesson:'Teste local'}:{approve:true,reason:'Teste'};
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(answer)}]}}]});
 });
 await scheduled(d,enabled);
 const row=d.sql.prepare("SELECT status,votes_json FROM ai_proposals WHERE id='vote'").get();
 assert.equal(Object.keys(JSON.parse(row.votes_json)).length,5);
 if(verdict==='pausado'){assert.equal(row.status,'executive_review');assert.deepEqual(await readSite(d),site);return;}
 assert.equal(row.status,verdict==='support'?'awaiting_review':'vetoed');
 assert.equal(d.sql.prepare("SELECT outcome FROM ai_executive_decisions WHERE proposal_id='vote'").get().outcome,verdict);
 assert.deepEqual(await readSite(d),site);
});
for(const kind of ['social_creative','seo_guide'])test('Preservar o fluxo de '+kind+' nas duas versões',async t=>{
 for(const runner of [baseline,worker]){
  const d=await setup(t),site=await readSite(d);
  const p={...site.products.find(item=>item.visible && item.link && item.image),name:'Teste local',link:'https://meli.la/Ficticio123',image:'/media/'+'a'.repeat(64)+'.webp'};
  d.sql.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').run(JSON.stringify({fields:site.fields,products:[p]}));
  await old.ensureMedia(d);
  await (await local('lib/marketing.js')).ensureMarketing(d);
  d.sql.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').run('a'.repeat(64),'fixture',20,1,new Uint8Array(20));
  const campaignId='c-'+'c'.repeat(24);
  d.sql.prepare("INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated) VALUES(?,'Teste','instagram','feed','planned','2026-01-01','teste',?,1,1)").run(campaignId,p.id);
  d.sql.exec("UPDATE ai_agents SET enabled=1 WHERE id='ceo';UPDATE store_autopilot_settings SET auto_approve_low_risk=1,auto_schedule_creatives=1");
  const payload=kind==='social_creative'?{productId:p.id,name:p.name,link:p.link,campaignId,imagePath:p.image}:
    {productId:p.id,mode:'catalog-only',products:[p],slug:'teste',title:'Teste',summary:'Fictício',bodyHtml:'<p>Teste</p>',faq:[]};
  d.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES('test',1,'copywriter',?,'Teste',?,'awaiting_review')").run(kind,JSON.stringify(payload));
  await recordPrice(d,p,{id:crypto.randomUUID(),amount:12500});
  await scheduled(d,enabled,runner);
  assert.equal(d.sql.prepare("SELECT status FROM ai_proposals WHERE id='test'").get().status,kind==='social_creative'?'reviewed':'applied');
  assert.equal((await readSite(d)).revision,1);
  assert.equal(d.sql.prepare('SELECT count(*) n FROM store_autopilot_actions').get().n,1);
  if(kind==='social_creative')assert.equal(d.sql.prepare("SELECT status FROM ai_publish_queue WHERE creative_id='test'").get().status,'held');
  else assert.equal(d.sql.prepare('SELECT count(*) n FROM seo_guides').get().n,1);
 }
});
