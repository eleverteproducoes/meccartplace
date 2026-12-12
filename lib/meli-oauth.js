// Shared OAuth storage for Pages and scheduled Worker. Never log token responses.
const productionOrigin = 'https://meccartplace.pages.dev';
const previewOrigin = 'https://feature-control-theme.meccartplace.pages.dev';

export function oauthRedirect(request, env) {
  const origin = new URL(request.url).origin;
  if (origin === previewOrigin && env.MELI_OAUTH_ORIGIN === previewOrigin) {
    return previewOrigin + '/admin/oauth/callback';
  }
  if (origin === productionOrigin && (!env.MELI_OAUTH_ORIGIN || env.MELI_OAUTH_ORIGIN === productionOrigin)) {
    return productionOrigin + '/admin/oauth/callback';
  }
  return null;
}
const enc = new TextEncoder();
const dec = new TextDecoder();
export const b64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const unb64 = value => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/') + '='.repeat((4-value.length%4)%4)), c=>c.charCodeAt(0));
export const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export function configured(env) { return Boolean(env.TRAFFIC_DB && /^\d+$/.test(env.MELI_CLIENT_ID || '') && env.MELI_CLIENT_SECRET && env.MELI_TOKEN_KEY?.length >= 43); }
export async function initOAuth(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS meli_oauth_pending (state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meli_oauth_credentials (id INTEGER PRIMARY KEY CHECK(id=1), encrypted TEXT NOT NULL, expires INTEGER NOT NULL, version TEXT NOT NULL)')
  ]);
}
async function key(env) {
  const bytes = unb64(env.MELI_TOKEN_KEY);
  if(bytes.length !== 32) throw Error('OAUTH_KEY_INVALID');
  return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
}
async function seal(env, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('meccartplace:oauth:'+env.MELI_CLIENT_ID)},await key(env),enc.encode(JSON.stringify(data)));
  return b64(iv)+'.'+b64(new Uint8Array(bytes));
}
async function unseal(env, value) {
  const [iv,cipher] = value.split('.');
  const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:enc.encode('meccartplace:oauth:'+env.MELI_CLIENT_ID)},await key(env),unb64(cipher));
  return JSON.parse(dec.decode(bytes));
}
export async function exchange(env, params) {
  const response = await fetch('https://api.mercadolibre.com/oauth/token',{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},
    body:new URLSearchParams({...params,client_id:env.MELI_CLIENT_ID,client_secret:env.MELI_CLIENT_SECRET}),signal:AbortSignal.timeout(10000),redirect:'error'
  });
  if(!response.ok) throw Error('OAUTH_EXCHANGE_'+response.status);
  const data = await response.json();
  if(typeof data.access_token!=='string'||!data.access_token||typeof data.refresh_token!=='string'||!data.refresh_token||!Number.isFinite(data.expires_in)||data.expires_in<=0)throw Error('OAUTH_RESPONSE_INVALID');
  return {access_token:data.access_token,refresh_token:data.refresh_token,expires:Date.now()+data.expires_in*1000};
}
export async function saveOAuth(env,data,oldVersion=null) {
  const encrypted=await seal(env,data), version=random();
  const db=env.TRAFFIC_DB;
  if(oldVersion!==null) {
    const result=await db.prepare('UPDATE meli_oauth_credentials SET encrypted=?,expires=?,version=? WHERE id=1 AND version=?').bind(encrypted,data.expires,version,oldVersion).run();
    if(!result.meta.changes)throw Error('OAUTH_CONCURRENT_CHANGE');
  } else {
    await db.prepare('INSERT INTO meli_oauth_credentials(id,encrypted,expires,version) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET encrypted=excluded.encrypted,expires=excluded.expires,version=excluded.version').bind(encrypted,data.expires,version).run();
  }
}
// Called only inside the existing shared D1 automation lock.
export async function accessToken(env, {refresh = true} = {}) {
  if(env.MELI_ACCESS_TOKEN) return env.MELI_ACCESS_TOKEN;
  if(!configured(env))throw Error('OAUTH_NOT_CONFIGURED');
  await initOAuth(env.TRAFFIC_DB);
  const row=await env.TRAFFIC_DB.prepare('SELECT encrypted,expires,version FROM meli_oauth_credentials WHERE id=1').first();
  if(!row)throw Error('OAUTH_NOT_AUTHORIZED');
  const data=await unseal(env,row.encrypted);
  if(row.expires>Date.now()+120000)return data.access_token;
  if(!refresh)throw Error('OAUTH_REFRESH_REQUIRED');
  const fresh=await exchange(env,{grant_type:'refresh_token',refresh_token:data.refresh_token});
  await saveOAuth(env,fresh,row.version);
  return fresh.access_token;
}
