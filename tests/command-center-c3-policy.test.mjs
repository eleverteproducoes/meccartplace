import test from 'node:test';
import assert from 'node:assert/strict';
import {humanPublicationRequired,PRODUCTION_ORIGIN,PREVIEW_ORIGIN} from '../lib/human-publication-policy.js';
test('C3 unknown worker and alias contexts fail closed',()=>{
 assert.equal(humanPublicationRequired({}),true);
 assert.equal(humanPublicationRequired({MELI_OAUTH_ORIGIN:PREVIEW_ORIGIN}),true);
 assert.equal(humanPublicationRequired({MELI_OAUTH_ORIGIN:PRODUCTION_ORIGIN,REVIEW_DEDUP_PREVIEW:'1'}),true);
 assert.equal(humanPublicationRequired({MELI_OAUTH_ORIGIN:PRODUCTION_ORIGIN},new Request(PREVIEW_ORIGIN)),true);
 assert.equal(humanPublicationRequired({},new Request('https://abcd.meccartplace.pages.dev')),true);
 assert.equal(humanPublicationRequired({},'unparseable'),true);
 assert.equal(humanPublicationRequired({MELI_OAUTH_ORIGIN:PREVIEW_ORIGIN},new Request(PRODUCTION_ORIGIN)),true);
});
test('C3 explicit canonical production is the legacy compatibility scope',()=>{
 assert.equal(humanPublicationRequired({MELI_OAUTH_ORIGIN:PRODUCTION_ORIGIN}),false);
 assert.equal(humanPublicationRequired({},new Request(PRODUCTION_ORIGIN)),false);
});
