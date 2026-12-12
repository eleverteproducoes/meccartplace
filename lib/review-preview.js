import { catalogChangeKinds, decisionImpact, decisionResult } from '../assets/decision-model.js';
import { readSite } from './site.js';
import { verifiedOffers } from './agent-policy.js';
import { requiresReview } from './operator-queue.js';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const siteRoot = 'Vitrine (/)';
const catalogEditor = '/admin/editor#catalogo';
const imagePath = /^\/media\/[a-f0-9]{64}\.webp$/;
const trustedImage = /^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\/[^\s]+$/;

const textKeys = { update_seo: ['seoTitle','seoDescription'], update_product: ['name','description'] };

export function proposalTextChanges(kind, payload) {
  const keys = textKeys[kind];
  const source = kind === 'update_seo' ? payload.fields : payload.changes || payload.product;
  if (!keys || !source || typeof source !== 'object' || Array.isArray(source)) return null;
  const entries = Object.entries(source);
  if (!entries.length || entries.some(([key,value]) => !keys.includes(key) || typeof value !== 'string')) return null;
  return Object.fromEntries(entries);
}

export function proposedGallery(product, urls) {
  const current = product?.images || [];
  return [...current, ...[...new Set(urls)].filter(url => url !== product?.image && !current.includes(url)).slice(0, Math.max(0, 6 - current.length))];
}

export function reviewPreview(item, site, verifiedByProduct) {
  const p = item.payload || {};
  const product = site?.products.find(entry => entry.id === p.productId);
  const productName = product?.name || p.product?.name || p.name || 'Produto não encontrado';
  const siteUrl = product?.visible ? '/#' + encodeURIComponent(product.id) : '/';
  const productPath = [siteRoot, productName];
  const changes = [];
  const text = (label, before, after) => changes.push({ label, before: before ?? null, after: after ?? null });
  const photos = (label, before, after) => {
    const safe = urls => urls.filter(url => typeof url === 'string' && (imagePath.test(url) || trustedImage.test(url)));
    changes.push({ label, type: 'images', before: safe(before), after: safe(after) });
  };
  const impact = decisionImpact(item);
  const result = decisionResult(item);
  const base = { impact, result, changes, revision: site?.revision ?? null, alerts: [] };
  if (catalogChangeKinds.includes(item.kind) && !site) base.alerts.push('A versão atual da vitrine está indisponível.');
  if (p.productId && site && !product) base.alerts.push('O produto não está na versão atual da vitrine.');
  if (p.sourceLink && product && p.sourceLink !== product.link)
    base.alerts.push('O anúncio associado ao produto mudou desde a proposta.');

  if (item.kind === 'update_image') {
    const field = p.target === 'banner' || p.target === 'featuredImage' ? p.target : null;
    const label = field === 'banner' ? 'Banner principal' : field === 'featuredImage' ? 'Imagem de destaque' : 'Foto principal';
    photos(label, [field ? site?.fields[field] : product?.image], [p.imageUrl]);
    return { ...base, path: field ? [siteRoot, label] : [...productPath, label],
      siteUrl: field === 'featuredImage' ? '/#destaques' : field ? '/' : siteUrl,
      editorUrl: field ? '/admin/editor#conteudo' : catalogEditor };
  }
  if (item.kind === 'add_gallery_images') {
    const urls = Array.isArray(p.imageUrls) ? p.imageUrls : [];
    photos('Galeria', product?.images || [], proposedGallery(product, urls));
    return { ...base, path: [...productPath, 'Galeria'], siteUrl, editorUrl: catalogEditor };
  }
  if (item.kind === 'create_product') {
    text('Título', null, p.product?.name);
    text('Descrição', null, p.product?.description);
    text('Categoria', null, p.product?.category);
    photos('Foto principal', [], [p.product?.image]);
    text('Disponibilidade na vitrine', null, p.product?.visible === false ? 'Oculto' : 'Visível');
    return { ...base, path: [...productPath, 'Novo produto'], siteUrl: '/', editorUrl: catalogEditor };
  }
  if (item.kind === 'update_seo') {
    const proposed = p.fields || p;
    if (typeof proposed.seoTitle === 'string') text('Título SEO', site?.fields.seoTitle, proposed.seoTitle);
    if (typeof proposed.seoDescription === 'string') text('Descrição SEO', site?.fields.seoDescription, proposed.seoDescription);
    return { ...base, path: [siteRoot, 'SEO global', ...changes.map(change => change.label)], siteUrl: '/', editorUrl: '/admin/editor#seo' };
  }
  const verified = verifiedByProduct.get(p.productId);
  if (item.kind === 'update_product') {
    const proposed = p.changes || p.product || {};
    for (const [key, label] of [['name', 'Título'], ['description', 'Descrição']]) {
      if (typeof proposed[key] === 'string') text(label, product?.[key], proposed[key]);
    }
    if (typeof proposed.price === 'string') text('Preço', verified ? money.format(verified.amount / 100) : null, proposed.price);
    return { ...base, path: [...productPath, ...changes.map(change => change.label)], siteUrl, editorUrl: catalogEditor };
  }
  if (item.kind === 'campaign_draft') {
    text('Preço conferido', verified ? money.format(verified.amount / 100) : null, Number.isSafeInteger(p.amount) ? money.format(p.amount / 100) : null);
    text('Legenda do rascunho', null, p.caption);
    return { ...base, path: ['Marketing', 'Campanhas', productName], siteUrl, editorUrl: '/admin/marketing#campanhas' };
  }
  if (item.kind === 'social_reply') {
    text('Resposta ao comentário', null, p.reply);
    return { ...base, path: ['Marketing', 'Instagram', 'Resposta manual'], editorUrl: '/admin/conexoes#instagram' };
  }
  return { ...base, path: ['Marketing', 'Criativos', productName], siteUrl, editorUrl: '/admin/criativos' };
}

export async function loadReviewQueue(db, selected = '') {
  const { results } = await db.prepare(`SELECT id,kind,title,payload_json,votes_json,detail,author_id,status,created_at,
    (SELECT e.rationale FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id) AS executive_rationale,
    EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id AND e.outcome='support') AS ceo_supported
    FROM ai_proposals
    WHERE ${requiresReview} OR (status='reviewed' AND kind IN ('social_reply','social_creative'))
      OR (status='awaiting_review' AND kind IN ('update_seo','update_product'))
    ORDER BY (id=?) DESC,(status='reviewed'),created_at,id LIMIT 100`).bind(selected).all();

  const items = results.map(({payload_json, votes_json, ceo_supported, ...item}) => ({
    ...item, ceoSupported: Boolean(ceo_supported), payload: JSON.parse(payload_json || '{}'), votes: JSON.parse(votes_json || '{}'),
  }));
  if (!items.length) return items;
  const site = items.some(item => item.kind !== 'social_reply') ? await readSite(db).catch(() => null) : null;
  const needsPrice = items.some(item => item.kind === 'campaign_draft' || item.kind === 'update_product');
  const offers = needsPrice && site ? await verifiedOffers(db, site).catch(() => []) : [];
  const verified = new Map(offers.map(offer => [offer.product.id, offer]));
  return items.map(item => ({
    ...item,
    actionable: item.status !== 'reviewed' && (!textKeys[item.kind] ||
      (Boolean(proposalTextChanges(item.kind, item.payload)) && item.ceoSupported)),
    preview: reviewPreview(item, site, verified),
  }));
}
