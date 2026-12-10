export async function onRequest({ next, request }) {
  const response = await next();
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Strict-Transport-Security', 'max-age=31536000');
  if (new URL(request.url).pathname !== '/') headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if (/^\/admin(?:\/|$)/.test(new URL(request.url).pathname)) {
    const policy = headers.get('Content-Security-Policy');
    if (policy) headers.set('Content-Security-Policy', policy.replace("style-src 'self'", "style-src 'self' https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"));
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
