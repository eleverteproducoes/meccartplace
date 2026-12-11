const encoder = new TextEncoder();

async function authorized(request, secret) {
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

export async function onRequest({ request, env, next }) {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 32) {
    return new Response('Painel ainda não configurado.', { status: 503, headers });
  }
  if (!(await authorized(request, env.ADMIN_PASSWORD))) {
    headers.set('WWW-Authenticate', 'Basic realm="MECCARTPLACE", charset="UTF-8"');
    return new Response('Acesso restrito.', { status: 401, headers });
  }
  const response = await next();
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('X-Frame-Options','DENY');
  headers.set('Referrer-Policy','no-referrer');
  headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(response.headers.get('Content-Type')?.includes('text/html')) headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; font-src 'self' https://cdn.jsdelivr.net data:; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  for (const [name, value] of headers) response.headers.set(name, value);
  return response;
}
