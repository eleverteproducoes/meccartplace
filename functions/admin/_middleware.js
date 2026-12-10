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
  for (const [name, value] of headers) response.headers.set(name, value);
  return response;
}
