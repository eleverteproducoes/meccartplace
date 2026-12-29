import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {ensureTeam} from '../lib/ai-team.js';
import {ensureErp} from '../lib/erp.js';
import {ensurePriceReview} from '../lib/erp-price-review.js';
import {ensureAffiliateReleaseLinks} from '../lib/affiliate-link-guard.js';
import {initialSite} from '../lib/defaults.js';
import {requireSiteReleaseOutboxSchema} from '../lib/site-release-outbox.js';
import {requireAdministrativeReceipts} from '../lib/administrative-receipts.js';
import {requirePublicationActionSchema} from '../lib/publication-action-receipts.js';
import {browserManualReady} from '../lib/browser-manual.js';
import {officialIdentityReady} from '../lib/official-price-identity.js';
import {requireTransactionInvariants} from '../lib/transaction-invariants.js';
test('C4 full pending Preview migration sequence is repeatable and preserves existing publication, link, traffic and review rows',async()=>{
 const sql=new DatabaseSync(':memory:');
 class Stmt{constructor(q,a=[]){this.q=q;this.a=a}bind(...a){return new Stmt(this.q,a)}async first(){return sql.prepare(this.q).get(...this.a)??null}async all(){return {results:sql.prepare(this.q).all(...this.a)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.a).changes)}}}}
 const db={prepare:q=>new Stmt(q),async batch(rows){sql.exec('BEGIN');try{const res=[];for(const r of rows)res.push(/^\s*SELECT\b/i.test(r.q)?await r.all():await r.run());sql.exec('COMMIT');return res}catch(e){sql.exec('ROLLBACK');throw e}}};
 const apply=name=>sql.exec(readFileSync('infra/'+name,'utf8'));
 apply('001-foundation.sql');await ensureTeam(db);await ensureErp(db);await ensureAffiliateReleaseLinks(db);
 apply('002-traffic-sources-preview.sql');apply('003-price-collection-preview.sql');apply('production-erp-price-review.sql');await ensurePriceReview(db);apply('004-browser-manual-preview.sql');
 const p=initialSite.products[0];
 sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify(initialSite));
 sql.prepare('INSERT INTO traffic VALUES(1,?,4)').run('view');
 sql.prepare('INSERT INTO affiliate_release_links VALUES(?,?,?,?,?,?,?)').run('catalog',p.id,p.id,JSON.stringify([p.name,p.category,p.description,p.link]),p.link,'https://produto.mercadolivre.com.br/MLB-123456789',1000);
 sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES('legacy',1,'publisher','seo_guide','Legado','{}','reviewed')").run();
 const names=['site_versions','traffic','affiliate_release_links','ai_proposals','decision_logs','offer_price_history','offer_price_sources'];
 const before=names.map(n=>sql.prepare('SELECT * FROM '+n).all());
 const migrations=['005-site-release-preview.sql','006-publication-human-preview.sql','007-official-price-review-preview.sql','008-site-release-guard-preview.sql','009-site-release-outbox-preview.sql','010-human-link-audit-preview.sql','011-administrative-receipts-preview.sql','012-publication-action-receipts-preview.sql','013-browser-manual-verified-preview.sql','014-official-price-identity-preview.sql','015-transaction-invariants-preview.sql','016-human-publication-receipt-immutability-preview.sql'];
 for(let i=0;i<2;i++)for(const file of migrations){apply(file);assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok',file);assert.deepEqual(names.map(n=>sql.prepare('SELECT * FROM '+n).all()),before,file);}
 await requireSiteReleaseOutboxSchema(db);await requireAdministrativeReceipts(db);await requirePublicationActionSchema(db);
 assert.equal(await browserManualReady(db),true);assert.equal(await officialIdentityReady(db),true);await requireTransactionInvariants(db);
 for(const t of ['site_release_outbox','human_link_receipts','administrative_receipts','publication_action_receipts','official_price_identities','transaction_invariants','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT count(*) n FROM '+t).get().n,0,'no historical attribution '+t);
 sql.close();
});
