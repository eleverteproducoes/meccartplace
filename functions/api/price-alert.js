export function onRequestPost() {
  return Response.json({ error: 'O cadastro para alertas de preço está temporariamente indisponível.' }, {
    status: 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
