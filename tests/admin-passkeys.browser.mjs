import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';
import { onRequest as admin } from '../functions/admin/_middleware.js';
import { onRequest as site } from '../functions/_middleware.js';
import { onRequestGet as app } from '../functions/admin/aplicativo.js';
import { PASSKEY_ORIGIN } from '../lib/admin-passkeys.js';

const origin = PASSKEY_ORIGIN;
const samplePassword = 'test-fixture-password-not-used-in-live-env';
if (!crypto.subtle.timingSafeEqual) {
  const { timingSafeEqual } = await import('node:crypto');
  crypto.subtle.timingSafeEqual = (a,b) => timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
const sqlite = new DatabaseSync(':memory:');
function prepare(sql, params = []) {
  const execute = () => sqlite.prepare(sql);
  return {
    sql, params, bind: (...args) => prepare(sql,args),
    run: async () => ({meta:{changes:execute().run(...params).changes}}),
    all: async () => ({results:execute().all(...params)}),
    first: async () => execute().get(...params) ?? null,
  };
}
const db = {
  prepare,
  async batch(steps) {
    sqlite.exec('BEGIN');
    try {
      const out = [];
      for (const step of steps) out.push(await step.run());
      sqlite.exec('COMMIT');
      return out;
    } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  },
};
const env = {ADMIN_PASSWORD:samplePassword, TRAFFIC_DB:db};
const run = request => site({request,env,next:()=>admin({
  request,env,next:()=>new URL(request.url).pathname === '/admin/aplicativo'
    ? app({request})
    : new Response('<h1>Comando de teste</h1>',{headers:{'Content-Type':'text/html; charset=utf-8'}}),
})});
const api = (body,extra={},url=origin) => run(new Request(url+'/admin/passkey',{
  method:'POST',headers:{'Content-Type':'application/json',Origin:url,...extra},body:JSON.stringify(body),
}));
assert.equal((await api({action:'auth-options'},{Origin:'https://example.org'})).status,403);
assert.equal((await api({action:'keys'})).status,401);
assert.equal((await api({action:'register-options',password:samplePassword})).status,401);
assert.equal((await api({action:'auth-options'},{},'https://meccartplace.pages.dev')).status,404);
assert.equal((await (await run(new Request('https://meccartplace.pages.dev/admin/aplicativo'))).text()).includes('passkey-login'),false);

const browser = await chromium.launch({executablePath:process.env.TEST_CHROMIUM_PATH || undefined, args:['--no-sandbox']});
try {
  const context = await browser.newContext({locale:'pt-BR',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{
    protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true,
  }});
  const captured = {};
  await context.route('**/*',async route => {
    const req = route.request(), parsed = new URL(req.url());
    if (parsed.origin !== origin) return route.abort();
    if (parsed.pathname.startsWith('/assets/')) {
      if (!/\.(?:css|js|svg)$/.test(parsed.pathname)) return route.fulfill({status:404});
      const body = await readFile(new URL('..'+parsed.pathname,import.meta.url)).catch(()=>null);
      return route.fulfill({status:body?200:404,body:body ?? '',contentType:parsed.pathname.endsWith('.js')?'application/javascript':parsed.pathname.endsWith('.css')?'text/css':'image/svg+xml'});
    }
    const headers = await req.allHeaders();
    const actual = new Request(req.url(),{method:req.method(),headers,body:req.postDataBuffer() || undefined});
    if (parsed.pathname === '/admin/passkey' && req.postDataJSON()?.action === 'auth-finish') {
      const forged = req.postDataJSON();
      const signature = forged.credential.response.signature;
      forged.credential.response.signature = (signature[0] === 'A' ? 'B' : 'A')+signature.slice(1);
      const rejection = await api(forged,{Cookie:headers.cookie});
      assert.equal(rejection.status,401);
      assert.equal(rejection.headers.getSetCookie().some(c=>c.startsWith('mc_admin_session=')),false);
    }
    const response = await run(actual);
    if (parsed.pathname === '/admin/passkey' && req.postDataJSON()?.action.endsWith('-finish')) {
      captured[req.postDataJSON().action] = {body:req.postDataJSON(),headers};
    }
    const cookies = response.headers.getSetCookie();
    const output = Object.fromEntries(response.headers.entries());
    // Playwright routes only the original request of a redirect chain.
    if (response.status === 303) {
      return route.fulfill({status:200,headers:{"content-type":"text/html","set-cookie":cookies.join("\n")},body:`<meta http-equiv="refresh" content="0; url=${output.location}">`});
    }
    if (cookies.length) output['set-cookie'] = cookies.join('\n');
    return route.fulfill({status:response.status,headers:output,body:Buffer.from(await response.arrayBuffer())});
  });

  await page.goto(origin+'/admin/aplicativo');
  await page.getByRole('button',{name:'Entrar com digital ou chave de acesso'}).waitFor();
  await page.locator('#password').fill(samplePassword);
  await page.getByRole('button',{name:'Entrar no painel',exact:true}).click();
  await page.locator('#passkey-title').waitFor();
  await page.getByText('Nenhuma chave cadastrada.').waitFor();
  await page.locator('#passkey-password').fill('senha-errada');
  await page.getByRole('button',{name:'Cadastrar chave de acesso'}).click();
  await page.locator('#passkey-settings-status').getByText('Senha incorreta.').waitFor();
  await page.locator('#passkey-password').fill(samplePassword);
  await page.getByRole('button',{name:'Cadastrar chave de acesso'}).click();
  await page.locator('#passkey-settings-status').getByText('Chave criada.',{exact:false}).waitFor();
  await page.getByRole('button',{name:/Revogar chave/}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  const enroll = captured['register-finish'];
  assert.equal((await api(enroll.body,{Cookie:enroll.headers.cookie})).status,409);
  assert.equal(sqlite.prepare('select count(*) AS n from admin_passkey_credentials').get().n,1);

  await page.goto(origin+'/admin/logout');
  await page.goto(origin+'/admin/aplicativo');
  await page.getByRole('button',{name:'Entrar com digital ou chave de acesso'}).click();
  await page.locator('#passkey-title').waitFor();
  await page.getByText('Último uso',{exact:false}).waitFor();
  const authentication = captured['auth-finish'];
  assert.ok(authentication);
  assert.equal((await api(authentication.body,{Cookie:authentication.headers.cookie})).status,401);

  const session = (await context.cookies(origin+'/admin/aplicativo')).find(c=>c.name==='mc_admin_session');
  assert.ok(session?.httpOnly && session.secure);
  const crossEnv = new Request('https://meccartplace.pages.dev/admin',{headers:{Cookie:`mc_admin_session=${session.value}`}});
  assert.equal((await run(crossEnv)).status,401);

  page.once('dialog', d=>d.accept());
  await page.locator('#passkey-password').fill(samplePassword);
  await page.getByRole('button',{name:/Revogar chave/}).click();
  await page.getByRole('button',{name:'Entrar no painel',exact:true}).waitFor();
  assert.equal(sqlite.prepare('select count(*) AS n from admin_passkey_credentials').get().n,0);
  await page.locator('#password').fill(samplePassword);
  await page.getByRole('button',{name:'Entrar no painel',exact:true}).click();
  await page.getByText('Nenhuma chave cadastrada.').waitFor();
  console.log('Passkeys: Preview-only, senha, cadastro, login, replay, revogação e tela móvel verificados.');
} finally { await browser.close(); }
