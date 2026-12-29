import {proposalOutsideSQL,visibleProductIds,scopeWhere,readPublishedQueueSite} from './review-product-scope.js';
import { hasHumanProposalReceipt } from './publication-human.js';
import { ensureReviewArchive, historySQL, reviewedSQL, allowedPendingStatuses, reviewViews, newerRelation, versionDeltas } from './review-versions.js';
import { describeVersion, ensureReviewDedupe, pendingDone, reviewHandle, reviewDecisionVersion } from './review-dedupe.js';
import { validProductImage } from '../assets/import-model.js';
import { catalogChangeKinds, decisionImpact, decisionResult } from '../assets/decision-model.js';
import { readSite } from './site.js';
import { verifiedOffers } from './agent-policy.js';
import { requiresReview } from './operator-queue.js';
import { today } from '../assets/finance-model.js';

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
  if(item.kind==='organic_editorial'){
    text('Variante',null,p.variant);
    text('Fatos verificados na fonte',null,p.facts);
    text('Para quem faz sentido',null,p.fits);
    text('Ressalva',null,p.caution);
    base.alerts.push('Sem alegação de preço, estoque ou desconto. Comissão ainda não confirmada.');
    return {...base,path:['Marketing','Editorial orgânico',productName],siteUrl,editorUrl:'/admin/marketing#editorial'};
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

const baseReview = `(
 ${requiresReview} OR (ai_proposals.status='reviewed' AND ai_proposals.kind IN ('social_reply','social_creative'))
 OR (ai_proposals.status='awaiting_review' AND ai_proposals.kind IN ('update_seo','update_product'))
 OR (ai_proposals.id=? AND ai_proposals.status='sent' AND ai_proposals.kind='social_reply')
)`;
const reviewFields=`ai_proposals.id,ai_proposals.kind,ai_proposals.title,ai_proposals.payload_json,
 ai_proposals.votes_json,ai_proposals.detail,ai_proposals.author_id,ai_proposals.status,ai_proposals.created_at,
 (SELECT e.rationale FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id) AS executive_rationale,
 EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id AND e.outcome='support') AS ceo_supported`;

async function exactQueue(db,selected,view='legacy',{readOnly=false,visibility='all',currentSite=null}={}){
 if(readOnly){
  if(view!=='pending')throw Error('Vista de leitura não suportada');
  const ready=await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='trigger' AND name IN ('review_exact_index_insert_v2','review_exact_index_update_v2','review_exact_index_delete_v1')").first();
  if(ready?.n!==3)throw Error('Índice de revisão indisponível');
 }else await ensureReviewDedupe(db);
 const modern=reviewViews.has(view);
 const history=view==='history';
 if(history)await ensureReviewArchive(db);
 const activeFilter=modern&&!history ? `AND ai_proposals.status IN ${allowedPendingStatuses}
  AND NOT EXISTS(SELECT 1 FROM review_exact_index i JOIN ai_proposals r ON r.id=i.proposal_id
    WHERE k.exact_key=i.exact_key AND r.status IN ('reviewed','sent'))` : '';
 const changedFilter=view==='changes' ? `AND (SELECT older.exact_key FROM review_exact_index older
   JOIN ai_proposals p ON p.id=older.proposal_id WHERE older.family_key=k.family_key AND p.status IN (${reviewedSQL})
     AND (p.created_at<ai_proposals.created_at OR (p.created_at=ai_proposals.created_at AND p.id<ai_proposals.id))
   ORDER BY p.created_at DESC,p.id DESC LIMIT 1)<>k.exact_key` : '';

 const scoped=visibility!=='all'&&currentSite&&Array.isArray(currentSite.products)&&!history;
 const restriction=scoped?`AND (ai_proposals.id=? OR k.exact_key=(SELECT selected.exact_key FROM review_exact_index selected WHERE selected.proposal_id=?) OR ${scopeWhere(proposalOutsideSQL(),visibility)})`:'';
 const {results}=await db.prepare(`WITH matches AS (
   SELECT ${reviewFields},k.exact_key,k.family_key,
    ${history?'archive.reason AS archive_reason, archive.archived_at, archive.replacement_id,':'NULL AS archive_reason, NULL AS archived_at, NULL AS replacement_id,'}
    (ai_proposals.id=? OR k.exact_key=(SELECT selected.exact_key FROM review_exact_index selected WHERE selected.proposal_id=?)) AS selected_match
   FROM ai_proposals LEFT JOIN review_exact_index k ON k.proposal_id=ai_proposals.id
    LEFT JOIN review_exact_decisions d ON d.exact_key=k.exact_key
    ${history?'LEFT JOIN review_version_archive archive ON archive.proposal_id=ai_proposals.id':''}
   WHERE ${history?`(k.exact_key IS NOT NULL OR ai_proposals.id=?) AND ai_proposals.status IN (${historySQL})`:
    `${baseReview} AND (ai_proposals.status IN ('reviewed','sent') OR NOT COALESCE(${pendingDone},0)) ${activeFilter} ${changedFilter}`} ${restriction}
  ), ranked AS (
   SELECT *,row_number() OVER(PARTITION BY COALESCE(exact_key,json_array('single',id))
    ORDER BY (status IN ('reviewed','sent')) DESC,ceo_supported DESC,created_at,id) AS representative
   FROM matches
  )
  SELECT * FROM ranked WHERE representative=1
  ORDER BY selected_match DESC,${modern?'COALESCE(archived_at,created_at) DESC,id DESC':"(status IN ('reviewed','sent')),created_at,id"} LIMIT ${readOnly?41:100}`)
  .bind(selected,selected,selected,...(scoped?[selected,selected,visibleProductIds(currentSite)]:[])).all();
 if(!results.length)return results;
 if(readOnly)return Promise.all(results.map(async({exact_key,family_key,representative,...item})=>({
  ...item,reviewFingerprint:await reviewHandle(exact_key),versionGroup:await reviewHandle(family_key),
 })));
 const ids=JSON.stringify(results.map(x=>x.id));
 const [duplicates,previous,later]=await Promise.all([
  db.prepare(`WITH seen AS (
    SELECT s.value representative_id,p.id,p.author_id,p.created_at,p.status,p.votes_json,
      count(*) OVER(PARTITION BY s.value) AS total, row_number() OVER(PARTITION BY s.value ORDER BY p.created_at DESC,p.id) AS position
    FROM json_each(?) s JOIN review_exact_index k ON k.proposal_id=s.value
    JOIN review_exact_index copy ON copy.exact_key=k.exact_key AND copy.proposal_id<>s.value
    JOIN ai_proposals p ON p.id=copy.proposal_id
   ) SELECT * FROM seen WHERE position<=12`).bind(ids).all(),
  db.prepare(`WITH earlier AS (
    SELECT s.value representative_id, p.title,p.payload_json,p.created_at, p.id,
     row_number() OVER(PARTITION BY s.value ORDER BY p.created_at DESC,p.id DESC) AS position
    FROM json_each(?) s JOIN review_exact_index k ON k.proposal_id=s.value
    JOIN ai_proposals current ON current.id=s.value
    JOIN review_exact_index sibling ON sibling.family_key=k.family_key AND sibling.exact_key<>k.exact_key
    JOIN ai_proposals p ON p.id=sibling.proposal_id
    WHERE (p.created_at<current.created_at OR (p.created_at=current.created_at AND p.id<current.id))
    ${view==='changes'?`AND p.status IN (${reviewedSQL})`:''}
   ) SELECT * FROM earlier WHERE position=1`).bind(ids).all(),
  modern&&!history ? db.prepare(`WITH later AS (
    SELECT s.value representative_id,p.id,p.title,p.payload_json,p.created_at,p.status,p.kind,p.author_id,p.votes_json,p.detail,n.exact_key,
     (SELECT e.rationale FROM ai_executive_decisions e WHERE e.proposal_id=p.id) AS executive_rationale,
     EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=p.id AND e.outcome='support') AS ceo_supported,
     row_number() OVER(PARTITION BY s.value ORDER BY p.created_at DESC,p.id DESC) AS position
    FROM json_each(?) s JOIN review_exact_index k ON k.proposal_id=s.value JOIN ai_proposals current ON current.id=s.value
    JOIN review_exact_index n ON n.family_key=k.family_key JOIN ai_proposals p ON p.id=n.proposal_id
    LEFT JOIN review_exact_decisions d ON d.exact_key=n.exact_key
    WHERE ${newerRelation('current','p','k','n')} AND d.state IS NULL
    AND NOT EXISTS(SELECT 1 FROM review_exact_index other JOIN ai_proposals r ON r.id=other.proposal_id
     WHERE other.exact_key=n.exact_key AND r.status IN ('reviewed','sent'))
   ) SELECT * FROM later WHERE position=1`).bind(ids).all() : {results:[]},
 ]);
 const byId=new Map();
 for(const row of duplicates.results){if(!byId.has(row.representative_id))byId.set(row.representative_id,[]);byId.get(row.representative_id).push(row);}
 const versionById=new Map(previous.results.map(row=>[row.representative_id,row]));
 const newerById=new Map(later.results.map(row=>[row.representative_id,row]));
 return Promise.all(results.map(async({exact_key,family_key,representative,...item})=>{
  const copies=byId.get(item.id)||[],prev=versionById.get(item.id);
  const reviewFingerprint=await reviewHandle(exact_key);
  const parsed=JSON.parse(item.payload_json||'{}');
  const versionChanges=prev?describeVersion(prev.title,JSON.parse(prev.payload_json),item.title,parsed):[];
  const next=newerById.get(item.id);
  const snapshot={title:item.title,payload:parsed};
  const previousVersion=prev?{id:prev.id,title:prev.title,createdAt:prev.created_at,differences:versionDeltas({title:prev.title,payload:JSON.parse(prev.payload_json)},snapshot)}:null;
  const replacement=next?{id:next.id,title:next.title,createdAt:next.created_at,fingerprint:await reviewHandle(next.exact_key),reviewDecisionVersion:await reviewDecisionVersion(next),
   differences:versionDeltas(snapshot,{title:next.title,payload:JSON.parse(next.payload_json)})}:null;
  const versionGroup=modern?await reviewHandle(family_key):null;
  return {...item,reviewFingerprint,reviewDecisionVersion:exact_key?await reviewDecisionVersion(item):null,versionChanges,previousVersion,replacement,versionGroup,duplicateCount:copies[0]?.total||0,
   occurrences:copies.map(({author_id,status,created_at,votes_json})=>({author_id,status,created_at,votes:JSON.parse(votes_json||'{}')}))};
 }));
}

export async function reviewRepresentative(db,id){
 const items=await exactQueue(db,id);
 return items.find(item=>item.id===id||item.selected_match)||null;
}

export async function loadReviewQueue(db, selected = '', {dedupe=false,view='legacy',readOnly=false,currentSite=null,now=Date.now(),visibility='all'}={}) {
  if(readOnly&&!dedupe)throw Error('Índice de revisão obrigatório');
  const scopedSite=visibility!=='all'?(readOnly?currentSite:await readPublishedQueueSite(db)):null;
 const results = dedupe ? await exactQueue(db,selected,view,{readOnly,visibility,currentSite:scopedSite}) : (await db.prepare(`SELECT id,kind,title,payload_json,votes_json,detail,author_id,status,created_at,
    (SELECT e.rationale FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id) AS executive_rationale,
    EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id AND e.outcome='support') AS ceo_supported
    FROM ai_proposals
    WHERE ${requiresReview} OR (status='reviewed' AND kind IN ('social_reply','social_creative'))
      OR (status='awaiting_review' AND kind IN ('update_seo','update_product'))
      OR (id=? AND status='sent' AND kind='social_reply')
    ORDER BY (id=?) DESC,(status='reviewed'),created_at,id LIMIT 100`).bind(selected,selected).all()).results;

  const items = results.map(({payload_json, votes_json, ceo_supported, ...item}) => ({
    ...item, ceoSupported: Boolean(ceo_supported), payload: JSON.parse(payload_json || '{}'), votes: JSON.parse(votes_json || '{}'),
  }));
  if (!items.length) return items;
  const site = scopedSite||(readOnly?currentSite:items.some(item => item.kind !== 'social_reply') ? await readSite(db).catch(() => null) : null);
  const priceDependent=item=>['campaign_draft','social_creative'].includes(item.kind);
  const needsPrice = items.some(item => (readOnly?priceDependent(item):productKinds.has(item.kind)) && item.payload.productId);
  const offers = needsPrice && site ? await (readOnly?verifiedOffers(db,site,now,undefined,{readOnly:true}):verifiedOffers(db, site)).catch(() => readOnly?null:[]) : [];
  const evidenceAvailable=!needsPrice||Boolean(site&&offers);

  const verified = new Map((offers||[]).map(offer => [offer.product.id, offer]));
  const receiptById=new Map(!readOnly&&dedupe?await Promise.all(results.filter(row=>['social_creative','social_reply','organic_editorial','campaign_draft'].includes(row.kind)).map(async row=>[row.id,await hasHumanProposalReceipt(db,row)])):[]);
  return items.map(item => ({
    ...item,
    ...(receiptById.has(item.id)?{humanReceipt:receiptById.get(item.id)}:{}),
    actionable: ['approved','awaiting_review'].includes(item.status) && (!textKeys[item.kind] ||
      (Boolean(proposalTextChanges(item.kind, item.payload)) && item.ceoSupported)),
    preview: reviewPreview(item, site, readOnly&&!priceDependent(item)?new Map():verified),
    ...(readOnly?{centralPriceDependent:priceDependent(item),centralPriceAvailable:evidenceAvailable,centralPriceExact:item.kind==='campaign_draft'&&verified.get(item.payload.productId)?.amount===item.payload.amount&&verified.get(item.payload.productId)?.product.link===item.payload.link&&item.payload.day===today(new Date(now))}:{}),
  }));
}
