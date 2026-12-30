import { jarvisAdminPaths } from '../../lib/jarvis-policy.js';
import { humanPublicationRequired, PREVIEW_ORIGIN } from '../../lib/human-publication-policy.js';
import { readSite } from '../../lib/site.js';
import { initialSite } from '../../lib/defaults.js';
import { brandValues, loginDefaults } from '../../assets/brand-model.js';
import { listSocial } from '../../lib/social-oauth.js';

const encoder = new TextEncoder();
const COOKIE_NAME = 'mc_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12;

function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/admin') && !value.startsWith('//') && !value.startsWith('/admin/login') && !value.startsWith('/admin/logout')
    ? value
    : '/admin';
}

function readCookie(request, name) {
  const raw = request.headers.get('Cookie');
  if (!raw) return '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return '';
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode('mc-session:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function toBase64Url(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromBase64Url(text) {
  const padded = text.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((text.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function createSessionToken(secret) {
  const exp = Date.now() + SESSION_TTL_SECONDS * 1000;
  const payload = toBase64Url(encoder.encode(JSON.stringify({ exp, id: crypto.randomUUID() })));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(payload)));
  return payload + '.' + toBase64Url(sig);
}

async function validSessionToken(token, secret) {
  if (!token || !token.includes('.') || token.length > 512) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64Url(sig), encoder.encode(payload));
    if (!ok) return false;
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    return Number.isFinite(data?.exp) && data.exp > Date.now() && typeof data.id==='string' ? data : false;
  } catch {
    return false;
  }
}

/* Jarvis API aliases require the existing signed session, never Basic auth. */
export async function signedJarvisActor(request,env){
 const secret=env?.ADMIN_PASSWORD;
 if(typeof secret!=='string'||secret.length<32)return null;
 const session=await validSessionToken(readCookie(request,COOKIE_NAME),secret);
 if(!session)return null;
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('jarvis-session:'+session.id)));
 return 'admin-session:'+Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
}
async function validPassword(password, secret) {
  if (typeof password !== 'string' || !password || password.length > 512) return false;
  const digest = value => crypto.subtle.digest('SHA-256', encoder.encode(value));
  const [actual, expected] = await Promise.all([digest(password), digest(secret)]);
  return crypto.subtle.timingSafeEqual(actual, expected);
}

async function authorized(request, secret) {
  const cookie = readCookie(request, COOKIE_NAME);
  if (cookie && await validSessionToken(cookie, secret)) return true;
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Basic ') || authorization.length > 512) return false;
  let supplied;
  try {
    supplied = atob(authorization.slice(6));
  } catch {
    return false;
  }
  const digest = value => crypto.subtle.digest('SHA-256', encoder.encode(value));
  const [actual, expected] = await Promise.all([digest(supplied), digest('admin:' + secret)]);
  return crypto.subtle.timingSafeEqual(actual, expected);
}

async function loadLoginFields(env) {
  try {
    const site = await readSite(env?.TRAFFIC_DB);
    return site?.fields || initialSite.fields;
  } catch {
    return initialSite.fields;
  }
}

async function loadLoginSocial(env) {
  try {
    if (!env?.TRAFFIC_DB) return [];
    const rows = await listSocial(env.TRAFFIC_DB);
    return rows.filter((r) => r.url && /^https:\/\/[^\s]+$/i.test(r.url));
  } catch {
    return [];
  }
}

function loginPage({ next = '/admin', error = '', fields = initialSite.fields, social = [] } = {}) {
  const f = { ...loginDefaults, ...fields };
  const brand = brandValues(f);
  const style = f.adminLoginStyle || 'dark';
  const radius = ({ square: '6px', soft: '18px', rounded: '28px' })[f.adminLoginRadius] || '18px';
  const logoSrc = f.adminLoginLogo === 'site' ? brand.brandLogo : '/assets/logo.svg';
  const title = (f.adminLoginTitle || loginDefaults.adminLoginTitle).trim();
  const subtitle = (f.adminLoginSubtitle || loginDefaults.adminLoginSubtitle).trim();

  const palette = style === 'light'
    ? {
        scheme: 'light',
        bg: '#f3f6fb',
        card: '#ffffff',
        border: '#dce3ed',
        text: '#202b3e',
        muted: '#52647b',
        inputBg: '#ffffff',
        inputBorder: '#cbd5e1',
        btnBg: '#385bc9',
        btnText: '#ffffff',
        logoWrap: logoSrc === '/assets/logo.svg' ? '#171719' : 'transparent',
      }
    : style === 'brand'
      ? {
          scheme: 'dark',
          bg: brand.ink,
          card: '#171719',
          border: 'rgba(255,255,255,.14)',
          text: '#ffffff',
          muted: '#cbd5e1',
          inputBg: '#101115',
          inputBorder: 'rgba(255,255,255,.22)',
          btnBg: brand.accent,
          btnText: brand.buttonText,
          logoWrap: 'transparent',
        }
      : {
          scheme: 'dark',
          bg: 'radial-gradient(circle at top,#22242c 0%,#121318 60%,#0c0d11 100%)',
          card: '#171719',
          border: '#2b2d36',
          text: '#ffffff',
          muted: '#a1a7b3',
          inputBg: '#101115',
          inputBorder: '#323540',
          btnBg: '#D6B66B',
          btnText: '#171719',
          logoWrap: 'transparent',
        };

  return `<!doctype html><html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Entrar no painel | MECCARTPLACE</title>
<link rel="icon" href="${escapeHtml(brand.brandFavicon)}">
<style>
  *,*::before,*::after{box-sizing:border-box}
  :root{color-scheme:${palette.scheme}}
  body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:${palette.bg};color:${palette.text};font-family:'DM Sans',system-ui,-apple-system,sans-serif}
  .login-card{width:100%;max-width:410px;background:${palette.card};border:1px solid ${palette.border};border-radius:${radius};padding:36px 32px 30px;box-shadow:0 24px 60px rgba(0,0,0,.28)}
  .login-logo-wrap{display:grid;place-items:center;margin:0 auto 22px;padding:${palette.logoWrap === 'transparent' ? '0' : '14px 18px'};border-radius:12px;background:${palette.logoWrap}}
  .login-logo{display:block;width:min(240px,100%);max-height:76px;object-fit:contain;margin:0 auto}
  h1{margin:0 0 6px;font-size:20px;font-weight:700;text-align:center;color:${palette.text}}
  .subtitle{margin:0 0 24px;font-size:13.5px;color:${palette.muted};text-align:center;line-height:1.45}
  .error{margin:0 0 18px;padding:11px 14px;border-radius:10px;background:rgba(220,38,38,.14);border:1px solid rgba(248,113,113,.38);color:${style === 'light' ? '#991b1b' : '#fecaca'};font-size:13.5px;text-align:center}
  label{display:block;margin:0 0 8px;font-size:13px;font-weight:600;color:${palette.muted}}
  input[type=password]{width:100%;padding:12px 14px;border-radius:10px;border:1px solid ${palette.inputBorder};background:${palette.inputBg};color:${palette.text};font-size:15px;outline:none;transition:border-color .15s,box-shadow .15s}
  input[type=password]:focus{border-color:${palette.btnBg};box-shadow:0 0 0 3px color-mix(in srgb,${palette.btnBg} 25%,transparent)}
  button{margin-top:18px;width:100%;padding:12px 16px;border:0;border-radius:10px;background:${palette.btnBg};color:${palette.btnText};font-size:15px;font-weight:700;cursor:pointer;transition:filter .15s}
  button:hover{filter:brightness(1.06)}
  button:focus-visible,a:focus-visible{outline:2px solid ${palette.btnBg};outline-offset:3px}
  .back{display:block;margin-top:20px;text-align:center;font-size:13px;color:${palette.muted};text-decoration:none}
  .back:hover{color:${palette.btnBg}}
  .social-links{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid ${palette.border}}
  .social-link{display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border-radius:999px;border:1px solid ${palette.border};font-size:12px;font-weight:600;color:${palette.muted};text-decoration:none;transition:border-color .15s,color .15s}
  .social-link:hover{border-color:${palette.btnBg};color:${palette.text}}
</style></head><body>
<main class="login-card">
  <div class="login-logo-wrap"><img class="login-logo" src="${escapeHtml(logoSrc)}" alt="MECCARTPLACE"></div>
  <h1>${escapeHtml(title)}</h1>
  <p class="subtitle">${escapeHtml(subtitle)}</p>
  ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
  <form method="POST" action="/admin/login">
    <input type="hidden" name="next" value="${escapeHtml(next)}">
    <label for="password">Senha de acesso</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus placeholder="••••••••">
    <button type="submit">Entrar no painel</button>
  </form>
  ${social.length ? `<nav class="social-links" aria-label="Redes e mídias">${social.map((r) => `<a class="social-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.name)}${r.handle ? ` · ${escapeHtml(r.handle)}` : ''}</a>`).join('')}</nav>` : ''}
  <a class="back" href="/">← Voltar para a vitrine</a>
</main></body></html>`;
}

function cookieFlags(url) {
  return `Path=/admin; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
}

function securityHeaders(headers, csp) {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (csp) headers.set('Content-Security-Policy', csp);
  return headers;
}

// Only this middleware can issue a one-use grant. JSON fields and agent options
// cannot reproduce the identity of the object passed through Pages context.data.
const catalogGrants = new WeakMap();

// C1: the human decision context cannot be supplied by a JSON field, Basic
// authentication, a collector key or an internal caller fabricating an actor.
// Bind to the signed cookie, the request context and the exact D1 binding.
const humanDecisionGrants = new WeakMap();
const decisionPreviewOrigin = PREVIEW_ORIGIN;
const humanDecisionPaths = new Set(['/admin/review-data','/admin/erp-data','/admin/review-publication','/admin/publication-handoff','/admin/team-data','/admin/instagram-one-click','/admin/brand-selection','/admin/affiliate-link-guard','/admin/browser-manual','/admin/marketing-data','/admin/campaign-pace','/admin/site','/admin/site-release']);
// C3: no Preview or unknown origin can enter legacy publication/approval routes.
const protectedMutationPaths=new Set([...humanDecisionPaths,'/admin/autopilot-data','/admin/offer-history','/admin/automation-state','/admin/jobs','/admin/editorial-data','/admin/organic-funnel','/admin/creative-data','/admin/maya-video','/admin/browser-manual','/admin/instagram-publication-permission','/admin/facebook-publication-permission']);
export function humanDecisionActorFor(data, request, db) {
  const grant=humanDecisionGrants.get(data?.humanDecisionGrant);
  return grant && grant.context===data && grant.db===db && grant.url===request?.url &&
    grant.method===request?.method && grant.expires>Date.now() &&
    grant.token===readCookie(request, COOKIE_NAME) && data.humanDecisionActor===grant.actor
    ? grant.actor : null;
}

export function consumeCatalogGrant(grant, db, id, revision) {
  const decision = catalogGrants.get(grant);
  catalogGrants.delete(grant);
  return !!decision && decision.db === db && decision.id === id &&
    decision.revision === revision && decision.expires > Date.now();
}

export async function onRequest({ request, env, next, data }) {
  const url = new URL(request.url);
  const path = url.pathname;
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });

  // Immutable Pages aliases for this project must not fall back to legacy
  // mutation semantics while bound to Preview D1. Canonical production and
  // the explicit Preview alias remain the only decision entry points.
  const decisionPath=path.replace(/\/+$/,'');
  const canonicalPreview=url.origin===decisionPreviewOrigin;
  const protectedPath=protectedMutationPaths.has(decisionPath);
  if (protectedPath&&['POST','PUT','PATCH','DELETE'].includes(request.method)&&
      ((canonicalPreview&&path!==decisionPath)||(!canonicalPreview&&humanPublicationRequired(env,request)))) {
    return Response.json({error:'Abra o ambiente canônico para registrar decisões.'},{status:404,headers});
  }

  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 32) {
    return new Response('Painel ainda não configurado.', { status: 503, headers });
  }

  if (path === '/admin/logout') {
    headers.set('Set-Cookie', `${COOKIE_NAME}=; Max-Age=0; ${cookieFlags(url)}`);
    headers.set('Location', new URL('/admin', url.origin).href);
    return new Response(null, { status: 303, headers });
  }

  if (path === '/admin/login' && request.method === 'POST') {
    if (request.headers.get('Origin') && request.headers.get('Origin') !== url.origin) {
      return new Response('Origem inválida.', { status: 403, headers });
    }
    const form = await request.formData().catch(() => null);
    const password = form?.get('password');
    const redirectTo = safeNext(form?.get('next'));
    if (await validPassword(password, env.ADMIN_PASSWORD)) {
      const token = await createSessionToken(env.ADMIN_PASSWORD);
      headers.set('Set-Cookie', `${COOKIE_NAME}=${token}; Max-Age=${SESSION_TTL_SECONDS}; ${cookieFlags(url)}`);
      headers.set('Location', new URL(redirectTo, url.origin).href);
      return new Response(null, { status: 303, headers });
    }
    const [fields, social] = await Promise.all([loadLoginFields(env), loadLoginSocial(env)]);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    securityHeaders(headers, "default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    headers.set('Referrer-Policy', 'same-origin');
    return new Response(loginPage({ next: redirectTo, error: 'Senha incorreta. Tente novamente.', fields, social }), { status: 401, headers });
  }

  if (!(await authorized(request, env.ADMIN_PASSWORD))) {
    // Jarvis aliases are JSON APIs. Never render/load the site or social login data on denied Jarvis requests.
    const wantsJson = jarvisAdminPaths.has(path) || request.method !== 'GET' || request.headers.get('Accept')?.includes('application/json');
    if (wantsJson) {
      return Response.json({ error: 'Acesso restrito.' }, { status: 401, headers });
    }
    const [fields, social] = await Promise.all([loadLoginFields(env), loadLoginSocial(env)]);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    securityHeaders(headers, "default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    headers.set('Referrer-Policy', 'same-origin');
    return new Response(loginPage({ next: path === '/admin/oauth/callback' ? '/admin/infraestrutura' : safeNext(path + url.search), fields, social }), { status: 401, headers });
  }

  // C1: only issue a verified human context on the isolated Preview for
  // explicit JSON decisions (including legacy DELETE, which the handler blocks).
  // Keep legacy production and non-decision endpoints unchanged.
  const cleanupRead=path==='/admin/product-cleanup-plan'&&request.method==='GET'&&(!request.headers.get('Origin')||request.headers.get('Origin')===url.origin)&&request.headers.get('Sec-Fetch-Site')!=='cross-site';
  if (data && url.origin===decisionPreviewOrigin && (humanDecisionPaths.has(path)||cleanupRead)) {
    delete data.humanDecisionActor;
    delete data.humanDecisionGrant;
    if (cleanupRead||(['POST','PUT','PATCH','DELETE'].includes(request.method) &&
        request.headers.get('Origin')===url.origin &&
        request.headers.get('Sec-Fetch-Site')!=='cross-site' &&
        /^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))) {
      const token=readCookie(request, COOKIE_NAME);
      const session=await validSessionToken(token,env.ADMIN_PASSWORD);
      if(session) {
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('erp-session:'+session.id)));
        const actor='admin-session:'+Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
        data.humanDecisionActor=actor;
        data.humanDecisionGrant=Object.freeze({});
        humanDecisionGrants.set(data.humanDecisionGrant,{context:data,db:env.TRAFFIC_DB,url:request.url,method:request.method,expires:session.exp,token,actor});
      }
    }
  }

  // Bind a single confirmed decision to the signed session, never to Basic or a collector key.
  if (data && request.method==='POST' && ['/admin/review-data','/admin/erp-data'].includes(path)) {
    delete data.catalogGrant;
    delete data.erpApprovalActor;
    if (request.headers.get('Origin')===url.origin && request.headers.get('Content-Type')==='application/json') {
      const session=await validSessionToken(readCookie(request, COOKIE_NAME), env.ADMIN_PASSWORD);
      if (session && path==='/admin/erp-data') {
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('erp-session:'+session.id)));
        data.erpApprovalActor='admin-session:'+Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
      } else if (session) {
        const body=await request.clone().json().catch(()=>null);
        if (body?.approve===true && !body.action && typeof body.id==='string' &&
            Number.isSafeInteger(body.revision) && body.revision>=0) {
          data.catalogGrant=Object.freeze({});
          catalogGrants.set(data.catalogGrant,{db:env.TRAFFIC_DB,id:body.id,revision:body.revision,expires:session.exp});
        }
      }
    }
  }
  // A manual evidence actor exists only for a signed interactive session.
  if (data && path === '/admin/browser-manual') {
    delete data.erpApprovalActor;
    if (['https://meccartplace.pages.dev','https://feature-control-theme.meccartplace.pages.dev'].includes(url.origin) &&
        (request.method==='GET'||request.method==='POST'&&request.headers.get('Origin')===url.origin&&request.headers.get('Content-Type')?.split(';')[0]==='application/json')) {
      const session=await validSessionToken(readCookie(request, COOKIE_NAME),env.ADMIN_PASSWORD);
      if(session){
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('erp-session:'+session.id)));
        data.erpApprovalActor='admin-session:'+Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
      }
    }
  }
  // The release handoff can copy an exact approved creative, never authorize a post.
  if (data && path === '/admin/publication-handoff') {
    delete data.publicationApprovalActor;
    if (request.method==='POST' && ['https://meccartplace.pages.dev','https://feature-control-theme.meccartplace.pages.dev'].includes(url.origin) && request.headers.get('Origin')===url.origin && request.headers.get('Content-Type')==='application/json') {
      const session=await validSessionToken(readCookie(request,COOKIE_NAME),env.ADMIN_PASSWORD);
      if(session){const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('publication-session:'+session.id)));data.publicationApprovalActor='admin-session:'+Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');}
    }
  }
  let response;
  try { response = await next(); }
  finally {
    if(data?.humanDecisionGrant) humanDecisionGrants.delete(data.humanDecisionGrant);
  }
  securityHeaders(headers);
  if (response.headers.get('Content-Type')?.includes('text/html')) {
    if (path === '/admin/revisoes') headers.set('Referrer-Policy', 'same-origin');
    headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; font-src 'self' https://cdn.jsdelivr.net data:; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  }
  if (path === '/admin/previews-redes' && headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', headers.get('Content-Security-Policy')
      .replace("data: blob:; connect-src", "data: blob: https://*.cdninstagram.com https://*.fbcdn.net; connect-src")
      + "; media-src 'self' blob: https://*.cdninstagram.com https://*.fbcdn.net; frame-src 'self' https://www.youtube-nocookie.com");
    headers.set('Referrer-Policy','strict-origin-when-cross-origin');
  }
  if (path === '/admin/social-profile-embed' && url.origin === 'https://feature-control-theme.meccartplace.pages.dev' && response.ok) {
    headers.set('Content-Security-Policy', "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src https://www.tiktok.com/embed.js; frame-src https://www.tiktok.com; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
  }
  for (const [name, value] of headers) response.headers.set(name, value);
  return response;
}
