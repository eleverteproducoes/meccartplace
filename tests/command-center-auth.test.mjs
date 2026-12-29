import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest as adminAuth} from '../functions/admin/_middleware.js';

const origin='https://feature-control-theme.meccartplace.pages.dev';
const endpoints=['/admin/command-center-queue','/admin/command-center-metrics'];
for(const path of endpoints)test('P2 endpoint remains behind admin middleware: '+path,async()=>{
 let nextCalls=0,dbCalls=0;
 const request=new Request(origin+path,{headers:{Accept:'application/json'}});
 const response=await adminAuth({request,env:{ADMIN_PASSWORD:'mock-only-long-password-over-32-characters',TRAFFIC_DB:{prepare(){dbCalls++;throw Error('DB must not be opened');}}},data:{},next(){nextCalls++;throw Error('unauthenticated request reached handler');}});
 assert.equal(response.status,401);assert.equal(nextCalls,0);assert.equal(dbCalls,0);
 assert.match(response.headers.get('Cache-Control')||'',/no-store/i);
});
