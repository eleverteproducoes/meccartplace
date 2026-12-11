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
  const payload = toBase64Url(encoder.encode(JSON.stringify({ exp })));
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
    return Number.isFinite(data?.exp) && data.exp > Date.now();
  } catch {
    return false;
  }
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

function loginPage({ next = '/admin', error = '' } = {}) {
  return `<!doctype html><html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Entrar no painel | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<style>
  *,*::before,*::after{box-sizing:border-box}
  :root{color-scheme:dark}
  body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:radial-gradient(circle at top,#22242c 0%,#121318 60%,#0c0d11 100%);color:#f3f4f6;font-family:'DM Sans',system-ui,-apple-system,sans-serif}
  .login-card{width:100%;max-width:410px;background:#171719;border:1px solid #2b2d36;border-radius:18px;padding:36px 32px 30px;box-shadow:0 24px 60px rgba(0,0,0,.55)}
  .login-logo{display:block;width:min(240px,100%);height:auto;margin:0 auto 22px}
  h1{margin:0 0 6px;font-size:20px;font-weight:700;text-align:center;color:#ffffff}
  .subtitle{margin:0 0 24px;font-size:13.5px;color:#a1a7b3;text-align:center;line-height:1.45}
  .error{margin:0 0 18px;padding:11px 14px;border-radius:10px;background:rgba(220,38,38,.14);border:1px solid rgba(248,113,113,.38);color:#fecaca;font-size:13.5px;text-align:center}
  label{display:block;margin:0 0 8px;font-size:13px;font-weight:600;color:#d1d5db}
  input[type=password]{width:100%;padding:12px 14px;border-radius:10px;border:1px solid #323540;background:#101115;color:#ffffff;font-size:15px;outline:none;transition:border-color .15s,box-shadow .15s}
  input[type=password]:focus{border-color:#D6B66B;box-shadow:0 0 0 3px rgba(214,182,107,.2)}
  button{margin-top:18px;width:100%;padding:12px 16px;border:0;border-radius:10px;background:#D6B66B;color:#171719;font-size:15px;font-weight:700;cursor:pointer;transition:filter .15s}
  button:hover{filter:brightness(1.06)}
  button:focus-visible,a:focus-visible{outline:2px solid #D6B66B;outline-offset:3px}
  .back{display:block;margin-top:20px;text-align:center;font-size:13px;color:#9ca3af;text-decoration:none}
  .back:hover{color:#D6B66B}
</style></head><body>
<main class="login-card">
  <img class="login-logo" src="/assets/logo.svg" alt="MECCARTPLACE">
  <h1>Painel administrativo</h1>
  <p class="subtitle">Digite sua senha para gerenciar a vitrine, ofertas e finanças.</p>
  ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
  <form method="POST" action="/admin/login">
    <input type="hidden" name="next" value="${escapeHtml(next)}">
    <label for="password">Senha de acesso</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus placeholder="••••••••">
    <button type="submit">Entrar no painel</button>
  </form>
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

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  const path = url.pathname;
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });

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
    headers.set('Content-Type', 'text/html; charset=utf-8');
    securityHeaders(headers, "default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    return new Response(loginPage({ next: redirectTo, error: 'Senha incorreta. Tente novamente.' }), { status: 401, headers });
  }

  if (!(await authorized(request, env.ADMIN_PASSWORD))) {
    const wantsJson = request.method !== 'GET' || request.headers.get('Accept')?.includes('application/json');
    if (wantsJson) {
      return Response.json({ error: 'Acesso restrito.' }, { status: 401, headers });
    }
    headers.set('Content-Type', 'text/html; charset=utf-8');
    securityHeaders(headers, "default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    return new Response(loginPage({ next: safeNext(path + url.search) }), { status: 401, headers });
  }

  const response = await next();
  securityHeaders(headers);
  if (response.headers.get('Content-Type')?.includes('text/html')) {
    headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; font-src 'self' https://cdn.jsdelivr.net data:; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  }
  for (const [name, value] of headers) response.headers.set(name, value);
  return response;
}
