import { comparisonData, offerScore } from '../../lib/offer-score.js';
import { dailySeries } from '../../lib/price-series.js';
import { comparePricesBySource, offerProduct, priceHistory, recordPrice } from '../../lib/offer-history.js';
import { humanPublicationRequired } from '../../lib/human-publication-policy.js';
import { productId } from '../../assets/marketing-model.js';

const fail = (error, status) => Response.json({ error }, { status });

async function withProduct({ env, request }, action) {
  const id = new URL(request.url).searchParams.get('product');
  if (!productId(id)) return fail('Produto inválido.', 400);
  try {
    const product = await offerProduct(env.TRAFFIC_DB, id);
    if (!product) return fail('Produto indisponível no catálogo.', 404);
    return await action(env.TRAFFIC_DB, product);
  } catch {
    return fail('Histórico de preços indisponível.', 503);
  }
}

export function onRequestGet(context) {
  return withProduct(context, async (db, product) => {
    const params=new URL(context.request.url).searchParams;
    if(params.has('compare'))return comparisonData(db,product);
    if(params.has('score'))return offerScore(db,product,params.get('score'),null,Date.now(),params.get('target'));
    const period=new URL(context.request.url).searchParams.get('days');
    if (period!==null) {
      if (!['7','30','90'].includes(period)) return fail('Período inválido.',400);
      return Response.json(await dailySeries(db,product,Number(period)));
    }
    const [history, comparison] = await Promise.all([
      priceHistory(db, product),
      comparePricesBySource(db, product),
    ]);
    return Response.json({ history, comparison });
  });
}

export async function onRequestPost(context) {
  const { request } = context;
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('Content-Type') !== 'application/json') {
    return fail('Origem ou formato inválido.', 403);
  }
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 2000) return fail('Registro inválido.', 400);
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail('Preço inválido.', 400);
  }
  return withProduct(context, async (db, product) => {
    const params=new URL(request.url).searchParams;
    if(params.has('score'))return body?offerScore(db,product,params.get('score'),body,Date.now(),params.get('target')):fail('Dados inválidos.',400);
    if(humanPublicationRequired(context.env,request)){
      // An explicit alternate URL is only comparison/history evidence. The legacy
      // current-link (or blank-link manual) shortcut could masquerade as verified.
      const reference=typeof body?.referenceUrl==='string'?body.referenceUrl.trim().slice(0,500):'';
      if(!reference||reference===product.link)return fail('Registre a cotação pendente na Conferência rápida e aprove o registro exato no ERP.',409);
    }
    if (!body || !await recordPrice(db, product, body)) return fail('Preço inválido.', 400);
    const [history, comparison] = await Promise.all([
      priceHistory(db, product),
      comparePricesBySource(db, product),
    ]);
    return Response.json({ history, comparison });
  });
}
