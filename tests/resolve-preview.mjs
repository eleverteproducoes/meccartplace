import assert from 'node:assert/strict';
import {appendFileSync} from 'node:fs';
assert.equal(process.env.GITHUB_REF_NAME,'feature/control-theme','Preview branch only');
const {GITHUB_REPOSITORY:repo,GITHUB_SHA:sha,GITHUB_TOKEN:token}=process.env;
assert.ok(repo&&sha&&token);
for(let i=0;i<36;i++){
 const r=await fetch('https://api.github.com/repos/'+repo+'/commits/'+sha+'/check-runs',{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(15000)});
 assert.ok(r.ok,'Cannot read deployment checks: '+r.status);
 const data=await r.json();const check=data.check_runs.find(c=>c.name==='Cloudflare Pages'&&c.status==='completed');
 if(check){
  assert.equal(check.conclusion,'success','Pages deployment failed');
  const url=check.output?.summary?.match(/https:\/\/[a-f0-9]+\.meccartplace\.pages\.dev\b/i)?.[0];
  assert.ok(url,'No immutable Pages preview URL in deployment result');
  appendFileSync(process.env.GITHUB_ENV,'PREVIEW_URL='+url+'\n');console.log('Testing deployment '+sha+' at '+url);process.exit(0);
 }
 await new Promise(resolve=>setTimeout(resolve,10000));
}
throw Error('Pages deployment not confirmed for this commit within the test window');
