import { validBrand } from '../assets/brand-model.js';
import { MEDIA_PATH } from './media.js';
import { validOrder } from './page-layout.js';
import { initialSite } from './defaults.js';
import { publishedImagePath } from '../assets/published-catalog.js';

export function hydrateSite(revision, content) {
  const fields = { ...initialSite.fields, ...content.fields };
  // This legacy default was retired on 01/01/2027. Never expose the personal address.
  if (fields.email === 'contato@meccartplace.com') fields.email = initialSite.fields.email;
  return { revision, fields, products: content.products ?? initialSite.products };
}

export async function readSite(db) {
  if (!db) return { revision: 0, ...initialSite };
  let row;
  try {
    row = await db.prepare('SELECT revision, content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
  } catch (error) {
    if (!String(error).includes('no such table: site_versions')) throw error;
    await db.prepare('CREATE TABLE IF NOT EXISTS site_versions (revision INTEGER PRIMARY KEY, content TEXT NOT NULL)').run();
    row = await db.prepare('SELECT revision, content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
  }
  return row ? hydrateSite(row.revision, JSON.parse(row.content)) : { revision: 0, ...initialSite };
}

export function validSite(site) {
  const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  const image = value => text(value, 1000) && (MEDIA_PATH.test(value) ||
    /^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\/[^\s]+$/.test(value));
  if (!site?.fields || !Array.isArray(site.products) || site.products.length > 100) return false;
  if (!Object.keys(initialSite.fields).every(key => key === 'sections' ? typeof site.fields[key] === 'string' && site.fields[key].length <= 100 : text(site.fields[key], 1000))) return false;
  if (!['signature','minimal','midnight'].includes(site.fields.theme) || !['comfortable','compact'].includes(site.fields.layout)) return false;
  if (!validBrand(site.fields)) return false;
  if (!validOrder(site.fields.sectionOrder)) return false;
  const sections = site.fields.sections ? site.fields.sections.split(',') : [];
  if (new Set(sections).size !== sections.length || sections.some(s => !['categories','featured','how','about'].includes(s))) return false;
  if (site.fields.seoTitle.length > 100 || site.fields.seoDescription.length > 320 || site.fields.heroButton.length > 60) return false;
  if (!image(site.fields.banner) || !image(site.fields.featuredImage) ||
      !/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(site.fields.email)) return false;
  const ids = new Set();
  for (const item of site.products) {
    if (!item || typeof item.id !== 'string' || !/^(lattafa-yara|lattafa-asad|redmi-buds-6-play|apple-usb-c-20w|p-[a-f0-9]{20})$/.test(item.id)
      || ids.has(item.id) || !text(item.name, 140) || !text(item.category, 50)
      || !text(item.description, 500) || !(image(item.image)||publishedImagePath(item.image)) || (item.images !== undefined && (!Array.isArray(item.images) || item.images.length > 6 || !item.images.every(image))) || typeof item.visible !== 'boolean'
      || !text(item.link, 1000) || !/^https:\/\/(meli\.la\/[A-Za-z0-9]+|(?:www\.|produto\.)?mercadolivre\.com\.br\/[^\s]+)$/.test(item.link)) return false;
    ids.add(item.id);
  }
  return true;
}

export function extractMlbId(url) {
  const m = String(url || '').toUpperCase().match(/\b(MLB)-?(\d{6,14})\b/);
  return m ? `${m[1]}${m[2]}` : '';
}

export function findDuplicateProduct(products, link, resolvedUrl = '', excludeId = '') {
  const cleanLink = String(link || '').trim();
  const cleanResolved = String(resolvedUrl || '').trim();
  const mlbA = extractMlbId(cleanLink);
  const mlbB = extractMlbId(cleanResolved);
  return (products || []).find((p) => {
    if (!p || (excludeId && p.id === excludeId)) return false;
    if (cleanLink && p.link === cleanLink) return true;
    const pMlb = extractMlbId(p.link);
    return Boolean(pMlb && (pMlb === mlbA || pMlb === mlbB));
  }) || null;
}

export function productPublishChecklist(product) {
  const issues = [];
  if (!product?.image || !MEDIA_PATH.test(product.image)) issues.push('Foto principal ainda não salva localmente em /media/.');
  if (!product?.description || product.description.trim().length < 15) issues.push('Descrição curta demais para publicação.');
  if (!product?.link || !/^https:\/\/(meli\.la\/[A-Za-z0-9]+|(?:www\.|produto\.)?mercadolivre\.com\.br\/[^\s]+)$/.test(product.link)) {
    issues.push('Link de afiliado inválido.');
  }
  return { ok: issues.length === 0, issues };
}
