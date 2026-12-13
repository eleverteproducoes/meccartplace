import { validProductImage } from '../assets/import-model.js';
import { catalogChangeKinds, decisionImpact, decisionResult } from '../assets/decision-model.js';
import { readSite } from './site.js';
import { verifiedOffers } from './agent-policy.js';
import { requiresReview } from './operator-queue.js';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const siteRoot = 'Vitrine (/)';
const catalogEditor = '/admin/editor#catalogo';
const sellerDomains = new Set([
  'meli.la', 'mercadolivre.com.br', 'www.mercadolivre.com.br', 'produto.mercadolivre.com.br',
  'magazineluiza.com.br', 'www.magazineluiza.com.br', 'magazinevoce.com.br', 'www.magazinevoce.com.br',
  'divulgador.magalu.com', 'www.divulgador.magalu.com',
  'facebook.com', 'www.facebook.com', 'l.facebook.com', 'm.facebook.com',
  'fb.com', 'www.fb.com', 'instagram.com', 'www.instagram.com',
]);
const productKinds = new Set(['update_image', 'add_gallery_images', 'update_product', 'campaign_draft', 'social_creative']);
const safeText = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function approvedListing(value) {
  if (typeof value !== 'string' || value.length > 1000 || /[\s\\]/.test(value)) return null;
  const url = URL.parse(value);
  return url?.protocol === 'https:' && !url.port && !url.username && !url.password &&
    sellerDomains.has(url.hostname) && url.pathname !== '/' ? value : null;
}

function productCard(item, current, verified, fields) {
  const p = item.payload || {};
  const created = item.kind === 'create_product';
  if (!created && (!productKinds.has(item.kind) || !current || ['banner', 'featuredImage'].includes(p.target))) return null;
  const details = created ? p.product : current;
  if (!details || typeof details !== 'object') return null;

  const updates = item.kind === 'update_product' ? proposalTextChanges(item.kind, p) || {} : {};
  const hasNewImage = item.kind === 'update_image';
  const candidate = hasNewImage ? p.imageUrl : details.image;
  const isIllustration = typeof candidate === 'string' && (candidate.startsWith('https://images.unsplash.com/') ||
    Boolean(fields && [fields.banner, fields.featuredImage, fields.brandLogo, fields.brandFavicon].includes(candidate)));
  const image = !isIllustration && validProductImage(candidate) ? candidate : null;
  const historicalImport = created && p.source?.imageOrigin !== 'listing';
  const listingMatches = !p.sourceLink || p.sourceLink === details.link;
  const price = !created && listingMatches && verified?.product.link === details.link &&
    Number.isSafeInteger(verified.amount) && Number.isSafeInteger(verified.checkedAt) ?
    { label: money.format(verified.amount / 100), checkedAt: verified.checkedAt, source: verified.source } : null;

  return {
    title: safeText(updates.name ?? details.name, 140),
    description: safeText(updates.description ?? details.description, 500),
    category: safeText(details.category, 50),
    image,
    imageNote: isIllustration ? 'A imagem registrada é ilustrativa ou pertence à identidade da vitrine.' :
      image ? historicalImport ? 'Imagem proposta · origem não registrada' :
        created ? 'Imagem obtida da página do anúncio' :
          hasNewImage ? 'Imagem proposta pelo agente' : 'Imagem cadastrada na vitrine' :
        'Sem imagem de produto disponível.',
    listing: approvedListing(details.link),
    source: created && p.source ? { title: safeText(p.source.title, 180), description: safeText(p.source.description, 500) } : null,
    visibility: created ? details.visible === false ? 'Oculto após aprovação' : 'Visível após aprovação' :
      details.visible ? 'Visível na vitrine' : 'Oculto na vitrine',
    price,
  };
}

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
    const safe = urls => urls.filter(validProductImage);
    changes.push({ label, type: 'images', before: safe(before), after: safe(after) });
  };
  const impact = decisionImpact(item);
  const result = decisionResult(item);
  const verified = verifiedByProduct.get(p.productId);
  const base = { impact, result, changes, revision: site?.revision ?? null, alerts: [],
    product: productCard(item, product, verified, site?.fields) };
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
  if (item.kind === 'update_product') {
    const proposed = p.changes || p.product || {};
    for (const [key, label] of [['name', 'Título'], ['description', 'Descrição']]) {
      if (typeof proposed[key] === 'string') text(label, product?.[key], proposed[key]);
    }
    if (typeof proposed.price === 'string') text('Preço', verified ? money.format(verified.amount / 100) : null, proposed.price);
    return { ...base, path: [...productPath, ...changes.map(change => change.label)], siteUrl, editorUrl: catalogEditor };
  }
  if (item.kind === 'seo_guide') {
    text('Título do guia', null, p.title);
    text('Descrição', null, p.summary);
    text('Produtos no comparativo', null, Array.isArray(p.products) ? p.products.map(entry => entry.name).join(' · ') : null);
    return { ...base, path: [siteRoot, 'Guias', productName], siteUrl: '/guia', editorUrl: '/admin/criativos' };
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
      OR (id=? AND status='sent' AND kind='social_reply')
    ORDER BY (id=?) DESC,(status='reviewed'),created_at,id LIMIT 100`).bind(selected,selected).all();

  const items = results.map(({payload_json, votes_json, ceo_supported, ...item}) => ({
    ...item, ceoSupported: Boolean(ceo_supported), payload: JSON.parse(payload_json || '{}'), votes: JSON.parse(votes_json || '{}'),
  }));
  if (!items.length) return items;
  const site = items.some(item => item.kind !== 'social_reply') ? await readSite(db).catch(() => null) : null;
  const needsPrice = items.some(item => productKinds.has(item.kind) && item.payload.productId);
  const offers = needsPrice && site ? await verifiedOffers(db, site).catch(() => []) : [];
  const verified = new Map(offers.map(offer => [offer.product.id, offer]));
  return items.map(item => ({
    ...item,
    actionable: !['reviewed','sent'].includes(item.status) && (!textKeys[item.kind] ||
      (Boolean(proposalTextChanges(item.kind, item.payload)) && item.ceoSupported)),
    preview: reviewPreview(item, site, verified),
  }));
}
