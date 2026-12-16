import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from './vendor/webauthn.mjs';

export const PASSKEY_ORIGIN = 'https://feature-control-theme.meccartplace.pages.dev';
const rpID = new URL(PASSKEY_ORIGIN).hostname;
const ttl = 180;
const challengeCookie = '__Secure-mc_passkey';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const keyIdPattern = /^[a-f0-9-]{36}$/;
const credPattern = /^[A-Za-z0-9_-]{1,2048}$/;
const maxKeys = 12;

function b64(data) {
  return btoa(String.fromCharCode(...data)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function bytes(s) {
  return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')), c => c.charCodeAt(0));
}
async function macKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode('mc-admin-passkeys:'+secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign','verify']);
}
async function signature(env, value) {
  return new Uint8Array(await crypto.subtle.sign('HMAC', await macKey(env.ADMIN_PASSWORD), encoder.encode(value)));
}
function cookie(value, age) {
  return `${challengeCookie}=${value}; Path=/admin/passkey; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
}
const clear = cookie('', 0);

async function seal(env, operation, challenge, link) {
  const value = b64(encoder.encode(JSON.stringify({ operation, challenge, link, expires: Date.now() + ttl*1000 })));
  return cookie(value + '.' + b64(await signature(env, 'challenge:'+value)), ttl);
}
async function open(env, readCookie, operation, link) {
  const raw = readCookie(challengeCookie);
  if (raw.length > 1800) return null;
  const [part, mac, ...rest] = raw.split('.');
  if (!part || !mac || rest.length) return null;
  try {
    if (!await crypto.subtle.verify('HMAC', await macKey(env.ADMIN_PASSWORD), bytes(mac), encoder.encode('challenge:'+part))) return null;
    const data = JSON.parse(decoder.decode(bytes(part)));
    return data.operation === operation && data.link === link && data.expires > Date.now() ? data : null;
  } catch { return null; }
}

async function ensureTables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS admin_passkey_credentials (
      credential_id TEXT PRIMARY KEY NOT NULL, key_id TEXT UNIQUE NOT NULL, account TEXT NOT NULL,
      public_key TEXT NOT NULL, counter INTEGER NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS admin_passkey_spent (
      challenge TEXT PRIMARY KEY NOT NULL, expires_at INTEGER NOT NULL
    )`),
  ]);
}
export async function activePasskey(db, id) {
  if (!db || !keyIdPattern.test(id)) return false;
  try {
    return Boolean(await db.prepare('SELECT 1 AS active FROM admin_passkey_credentials WHERE key_id = ?').bind(id).first());
  } catch { return false; }
}
async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0, output = '';
  const streamDecoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(output + streamDecoder.decode());
    size += value.byteLength;
    if (size > 16384) { await reader.cancel(); throw new Error('Request too large'); }
    output += streamDecoder.decode(value, {stream:true});
  }
}

export async function handlePasskey({ request, env, headers, readCookie, getSession, sessionCookieName, verifyPassword, issueSession }) {
  const url = new URL(request.url);
  const respond = (data, status = 200, setCookie) => {
    if (setCookie) headers.append('Set-Cookie', setCookie);
    return Response.json(data, {status, headers});
  };
  const fail = (message, status = 400, setCookie) => respond({error:message}, status, setCookie);
  if (url.origin !== PASSKEY_ORIGIN) return fail('Não encontrado.', 404);
  if (request.method !== 'POST') return fail('Método não permitido.', 405);
  if (request.headers.get('Origin') !== PASSKEY_ORIGIN ||
      !/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '') ||
      request.headers.get('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site') !== 'same-origin') {
    return fail('Origem inválida.', 403);
  }
  if (!env.TRAFFIC_DB) return fail('Chaves de acesso temporariamente indisponíveis.', 503);

  let body;
  try { body = await readJson(request); } catch { return fail('Pedido inválido.'); }
  const {action, password, credential, keyId} = body || {};
  const isManagement = ['keys','register-options','register-finish','revoke'].includes(action);
  const db = env.TRAFFIC_DB;
  try {
    let link = '';
    if (isManagement) {
      const session = await getSession();
      if (!session || session.passkey && !await activePasskey(db, session.passkey)) return fail('Entre no painel novamente.', 401);
      link = b64(await signature(env, 'session:'+readCookie(sessionCookieName)));
      if (['register-options','revoke'].includes(action) && !await verifyPassword(password)) {
        return fail('Senha incorreta.', 403);
      }
    }

    if (action === 'auth-options') {
      // Only verified enrollments create tables, and unauthenticated options do not write to D1.
      const options = await generateAuthenticationOptions({rpID, timeout: 90000, userVerification:'required'});
      return respond({options}, 200, await seal(env, 'auth', options.challenge, link));
    }

    const identity = await signature(env, 'admin-user:'+PASSKEY_ORIGIN);
    const account = b64(identity);
    if (action === 'keys' || action === 'register-options') {
      await ensureTables(db);
      const {results} = await db.prepare('SELECT credential_id,key_id,created_at,last_used FROM admin_passkey_credentials WHERE account = ? ORDER BY created_at DESC LIMIT 12').bind(account).all();
      if (action === 'keys') return respond({keys:results.map(({key_id,created_at,last_used})=>({id:key_id,createdAt:created_at,lastUsed:last_used}))});
      if (results.length >= maxKeys) return fail('Remova uma chave antes de cadastrar outra.', 409);
      const options = await generateRegistrationOptions({
        rpName:'MECCARTPLACE Preview', rpID, userName:'admin-preview', userDisplayName:'MECCARTPLACE • Admin Preview', userID:identity,
        timeout:90000, attestationType:'none', supportedAlgorithmIDs:[-7,-257],
        authenticatorSelection:{authenticatorAttachment:'platform', residentKey:'required', userVerification:'required'},
        excludeCredentials:results.map(row=>({id:row.credential_id})),
      });
      return respond({options}, 200, await seal(env, 'register', options.challenge, link));
    }
    if (action === 'revoke') {
      if (typeof keyId !== 'string' || !keyIdPattern.test(keyId)) return fail('Chave inválida.');
      await db.prepare('DELETE FROM admin_passkey_credentials WHERE key_id = ? AND account = ?').bind(keyId,account).run();
      return respond({ok:true});
    }
    if (action !== 'auth-finish' && action !== 'register-finish') return fail('Pedido inválido.');
    const enrolling = action === 'register-finish';
    const expired = 'A confirmação expirou ou já foi usada. Tente novamente.';
    const rejected = 'Não foi possível confirmar a chave de acesso. Tente novamente ou use a senha.';
    const ticket = await open(env,readCookie,enrolling?'register':'auth',link);
    if (!ticket) return fail(expired, 401, clear);
    if (typeof credential?.id !== 'string' || !credPattern.test(credential.id) || !credential.response) return fail(rejected, 401, clear);
    const verify = {response:credential, expectedChallenge:ticket.challenge, expectedOrigin:PASSKEY_ORIGIN, expectedRPID:rpID, requireUserVerification:true};
    const now = Date.now();
    const clean = db.prepare('DELETE FROM admin_passkey_spent WHERE expires_at < ?').bind(now);
    const consume = db.prepare('INSERT OR IGNORE INTO admin_passkey_spent(challenge,expires_at) VALUES (?,?)').bind(ticket.challenge,ticket.expires);

    if (enrolling) {
      if (credential.authenticatorAttachment && credential.authenticatorAttachment !== 'platform') return fail(rejected, 401, clear);
      const result = await verifyRegistrationResponse({...verify, supportedAlgorithmIDs:[-7,-257]}).catch(()=>null);
      if (!result?.verified || !result.registrationInfo) return fail(rejected, 401, clear);
      const entry = result.registrationInfo.credential;
      // The D1 batch is atomic. A uniqueness error rolls back the replay marker too.
      const insert = db.prepare(`INSERT INTO admin_passkey_credentials
        (credential_id,key_id,account,public_key,counter,created_at)
        SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM admin_passkey_credentials WHERE account=?) < ?
        AND NOT EXISTS (SELECT 1 FROM admin_passkey_spent WHERE challenge=?)`)
        .bind(entry.id,crypto.randomUUID(),account,b64(entry.publicKey),entry.counter,now,account,maxKeys,ticket.challenge);
      const [, added] = await db.batch([clean,insert,consume]);
      if (added.meta.changes !== 1) return fail(expired,409,clear);
      return respond({ok:true},201,clear);
    }

    const entry = await db.prepare('SELECT * FROM admin_passkey_credentials WHERE credential_id = ? AND account = ?').bind(credential.id,account).first();
    if (!entry || credential.response.userHandle !== account) return fail(rejected,401,clear);
    const result = await verifyAuthenticationResponse({
      ...verify, credential:{id:entry.credential_id,publicKey:bytes(entry.public_key),counter:entry.counter},
    }).catch(()=>null);
    if (!result?.verified) return fail(rejected,401,clear);
    const update = db.prepare(`UPDATE admin_passkey_credentials SET counter = ?, last_used = ?
      WHERE key_id = ? AND counter = ? AND NOT EXISTS (SELECT 1 FROM admin_passkey_spent WHERE challenge = ?)`)
      .bind(result.authenticationInfo.newCounter,now,entry.key_id,entry.counter,ticket.challenge);
    const [, updated] = await db.batch([clean,update,consume]);
    if (updated.meta.changes !== 1) return fail(expired,401,clear);
    headers.append('Set-Cookie', await issueSession(entry.key_id));
    return respond({ok:true},200,clear);
  } catch {
    return fail('Chaves de acesso temporariamente indisponíveis. Você ainda pode entrar com a senha.', 503, clear);
  }
}
