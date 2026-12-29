import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { onRequest as auth } from '../functions/admin/_middleware.js';

export const PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const password='fixture-password-not-a-secret-123';

// Test only: obtain an actual signed session from the middleware login, never
// forge the actor or grant, and forward the exact request through middleware.
export async function evidenceFixture(t,db){
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>delete crypto.subtle.timingSafeEqual);
 }
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:password};
 const login=await auth({env,data:{},request:new Request(PREVIEW+'/admin/login',{method:'POST',headers:{Origin:PREVIEW},body:new URLSearchParams({password})})});
 assert.equal(login.status,303);
 const cookie=login.headers.get('Set-Cookie').split(';')[0];
 return {
  env,
  call(request,handler,{signed=true,basic=false,data={}}={}){
   const headers=new Headers(request.headers);headers.set('Accept','application/json');
   if(signed)headers.set('Cookie',cookie);
   if(basic)headers.set('Authorization','Basic '+btoa('admin:'+password));
   const req=new Request(request,{headers});
   return auth({request:req,env,data,next:()=>handler({env,request:req,data})});
  }
 };
}
