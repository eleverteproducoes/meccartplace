// Shared OAuth storage for Pages and scheduled Worker. Never log token responses.
const productionOrigin = 'https://meccartplace.pages.dev';
export const previewOrigin = 'https://feature-control-theme.meccartplace.pages.dev';
export const requestedScopes = 'read offline_access';
const scopeSet = new Set(requestedScopes.split(' '));
const safeUserId = value => {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return '';
  const id = String(value ?? '');
  return /^[1-9][0-9]{0,18}$/.test(id) ? id : '';
};
const requireSeller = env => env.MELI_OAUTH_ORIGIN === previewOrigin || Boolean(env.MELI_EXPECTED_USER_ID);
const approvedGrant = data => {
  const scopes = new Set(typeof data?.scope === 'string' ? data.scope.trim().split(/\s+/) : []);
  return scopes.size === scopeSet.size && [...scopeSet].every(scope => scopes.has(scope));
};
export const expectedSellerConfigured = env => !requireSeller(env) || Boolean(safeUserId(env.MELI_EXPECTED_USER_ID));

export async function oauthSessionState(request, state) {
  const session = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)mc_admin_session=([A-Za-z0-9_.-]{1,512})(?:;|$)/)?.[1];
  if (!session) return null;
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256',
    enc.encode(JSON.stringify([new URL(request.url).origin, session, state])))));
}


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
export function configured(env) { return Boolean(env.TRAFFIC_DB && /^\d+$/.test(env.MELI_CLIENT_ID || '') && env.MELI_CLIENT_SECRET && /^[A-Za-z0-9_-]{43}$/.test(env.MELI_TOKEN_KEY || '') && expectedSellerConfigured(env)); }
export function canReadMarketplace(env) {
  return configured(env) || (!requireSeller(env) && Boolean(env.MELI_ACCESS_TOKEN));
}
export async function initOAuth(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS meli_oauth_pending (state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meli_oauth_credentials (id INTEGER PRIMARY KEY CHECK(id=1), encrypted TEXT NOT NULL, expires INTEGER NOT NULL, version TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meli_oauth_audit (id TEXT PRIMARY KEY, created INTEGER NOT NULL, event TEXT NOT NULL, result TEXT NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS meli_oauth_audit_created ON meli_oauth_audit(created)')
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
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const known = ['invalid_grant', 'invalid_client', 'invalid_scope', 'unauthorized_client', 'invalid_operator_user_id'];
    throw Error(known.includes(body?.error) ? 'OAUTH_' + body.error.toUpperCase() : 'OAUTH_EXCHANGE_' + response.status);
  }
  const data = await response.json();
  if(typeof data.access_token!=='string'||!data.access_token||typeof data.refresh_token!=='string'||!data.refresh_token||!Number.isFinite(data.expires_in)||data.expires_in<=0)throw Error('OAUTH_RESPONSE_INVALID');
  const grant = { access_token:data.access_token, refresh_token:data.refresh_token,
    expires:Date.now()+data.expires_in*1000, user_id:safeUserId(data.user_id), scope:typeof data.scope==='string' ? data.scope : '' };
  checkGrant(env, grant);
  return grant;
}

function checkGrant(env, grant, stored = false) {
  if (!requireSeller(env)) return;
  if (stored && (!grant.user_id || !grant.scope)) throw Error('OAUTH_REAUTHORIZE');
  if (grant.user_id !== safeUserId(env.MELI_EXPECTED_USER_ID)) throw Error('OAUTH_ACCOUNT_MISMATCH');
  if (!approvedGrant(grant)) throw Error('OAUTH_SCOPE_MISMATCH');
}

export async function verifySeller(env, grant) {
  if (!requireSeller(env)) return;
  const response = await fetch('https://api.mercadolibre.com/users/me', {
    headers: { Authorization:'Bearer ' + grant.access_token, Accept:'application/json' },
    signal:AbortSignal.timeout(8000), redirect:'error',
  });
  if (!response.ok) throw Error('OAUTH_IDENTITY_' + response.status);
  const profile = await response.json();
  if (safeUserId(profile?.id) !== grant.user_id) throw Error('OAUTH_ACCOUNT_MISMATCH');
}

const knownOAuthErrors = /^(?:OAUTH_(?:INVALID_GRANT|INVALID_CLIENT|INVALID_SCOPE|INVALID_OPERATOR_USER_ID|UNAUTHORIZED_CLIENT|ACCOUNT_MISMATCH|SCOPE_MISMATCH|REAUTHORIZE|EXCHANGE_\d{3}|IDENTITY_\d{3}|RESPONSE_INVALID|KEY_INVALID|CONCURRENT_CHANGE|NOT_AUTHORIZED|REFRESH_REQUIRED|NOT_CONFIGURED))$/;
export function oauthErrorCode(error) {
  return knownOAuthErrors.test(error?.message || '') ? error.message : 'OAUTH_UNAVAILABLE';
}

export async function auditOAuth(db, event, result) {
  const now = Date.now();
  await db.batch([
    db.prepare('INSERT INTO meli_oauth_audit VALUES(?,?,?,?)').bind(random(), now, event, result),
    db.prepare('DELETE FROM meli_oauth_audit WHERE created<?').bind(now - 30 * 86400000),
  ]);
}

export async function oauthStatus(env) {
  const status = { configured:configured(env), accountConfigured:expectedSellerConfigured(env), authorized:false, state:'not_configured', expires:null };
  if (!status.configured) return status;
  try {
    const row = await env.TRAFFIC_DB.prepare('SELECT encrypted,expires FROM meli_oauth_credentials WHERE id=1').first();
    if (!row) return { ...status, state:'not_authorized' };
    if (row.expires === -1) return { ...status, state:'reconnect' };
    const grant = await unseal(env, row.encrypted);
    checkGrant(env, grant, true);
    return { ...status, authorized:true, expires:new Date(row.expires).toISOString(), state:row.expires > Date.now() ? 'stored' : 'expired' };
  } catch (error) {
    if (/no such table: meli_oauth_credentials/i.test(error?.message || '')) return { ...status, state:'not_authorized' };
    const code = oauthErrorCode(error);
    return { ...status, state: ['OAUTH_ACCOUNT_MISMATCH','OAUTH_SCOPE_MISMATCH','OAUTH_REAUTHORIZE'].includes(code) ? 'reconnect' : 'unavailable' };
  }
}
export async function saveOAuth(env,data,oldVersion=null) {
  checkGrant(env, data);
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
  if(env.MELI_ACCESS_TOKEN && !requireSeller(env)) return env.MELI_ACCESS_TOKEN;
  if(!configured(env))throw Error('OAUTH_NOT_CONFIGURED');
  await initOAuth(env.TRAFFIC_DB);
  const row=await env.TRAFFIC_DB.prepare('SELECT encrypted,expires,version FROM meli_oauth_credentials WHERE id=1').first();
  if(!row)throw Error('OAUTH_NOT_AUTHORIZED');
  if(row.expires===-1)throw Error('OAUTH_REAUTHORIZE');
  const data=await unseal(env,row.encrypted);
  checkGrant(env, data, true);
  if(row.expires>Date.now()+120000)return data.access_token;
  if(!refresh)throw Error('OAUTH_REFRESH_REQUIRED');
  try {
    const fresh = await exchange(env,{grant_type:'refresh_token',refresh_token:data.refresh_token});
    await saveOAuth(env,fresh,row.version);
    await auditOAuth(env.TRAFFIC_DB, 'refresh', 'ok').catch(() => {});
    return fresh.access_token;
  } catch (error) {
    const reason = oauthErrorCode(error);
    if (['OAUTH_INVALID_GRANT','OAUTH_ACCOUNT_MISMATCH','OAUTH_SCOPE_MISMATCH'].includes(reason))
      await env.TRAFFIC_DB.prepare('UPDATE meli_oauth_credentials SET expires=-1 WHERE id=1 AND version=?')
        .bind(row.version).run().catch(() => {});
    await auditOAuth(env.TRAFFIC_DB, 'refresh', reason).catch(() => {});
    throw error;
  }
}


// Read-only helper for interactive research. It never refreshes or writes tokens,
// so user-triggered requests cannot race the automation token-refresh lock.
export async function currentAccessToken(env) {
  if (env.MELI_ACCESS_TOKEN && !requireSeller(env)) return env.MELI_ACCESS_TOKEN;
  if (!configured(env)) throw Error('OAUTH_NOT_CONFIGURED');
  await initOAuth(env.TRAFFIC_DB);
  const row = await env.TRAFFIC_DB.prepare('SELECT encrypted,expires FROM meli_oauth_credentials WHERE id=1').first();
  if (!row) throw Error('OAUTH_NOT_AUTHORIZED');
  if (row.expires === -1) throw Error('OAUTH_REAUTHORIZE');
  if (row.expires <= Date.now() + 120000) throw Error('OAUTH_REFRESH_REQUIRED');
  const grant = await unseal(env, row.encrypted);
  checkGrant(env, grant, true);
  return grant.access_token;
}
