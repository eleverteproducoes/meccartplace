import { identityKeys,productGroups } from './product-identity.js';
import { readSite } from './site.js';
import { currentAccessToken } from './meli-oauth.js';
import { recentProductDemand } from './agent-policy.js';

const DAY = 86400000;
const MODEL_NAMES = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];
const clean = (value, max = 500) => String(value ?? '').trim().slice(0, max);
const validWebUrl = (value, hosts) => {
  try {
    const url = new URL(String(value || ''));
    const allowed = hosts.some(host => host === 'mlstatic.com'
      ? url.hostname === host || url.hostname.endsWith('.' + host)
      : url.hostname === host || url.hostname === 'www.' + host);
    if (url.protocol === 'http:' && url.hostname.endsWith('.mlstatic.com')) url.protocol = 'https:';
    return url.protocol === 'https:' && allowed ? url.href : '';
  } catch { return ''; }
};

export async function ensureOpportunityRadar(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS opportunity_radar_items (
      listing_id TEXT PRIMARY KEY, title TEXT NOT NULL, category_id TEXT NOT NULL DEFAULT '',
      category_path TEXT NOT NULL DEFAULT '', keyword TEXT NOT NULL DEFAULT '',
      trend_position INTEGER NOT NULL DEFAULT 0, trend_group TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL DEFAULT 0, sold_quantity INTEGER,
      listing_url TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '',
      seller_id TEXT NOT NULL DEFAULT '', catalog_id TEXT NOT NULL DEFAULT '', brand_category TEXT NOT NULL DEFAULT '',
      brand_fit_score INTEGER, category_interest_score INTEGER NOT NULL DEFAULT 0,
      trend_signal_score INTEGER NOT NULL DEFAULT 0, strategy_score INTEGER,
      fit_reason TEXT NOT NULL DEFAULT '',
      image_rights TEXT NOT NULL DEFAULT 'pending', status TEXT NOT NULL DEFAULT 'candidate',
      first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS opportunity_radar_observations (
      id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, price_cents INTEGER NOT NULL DEFAULT 0,
      trend_position INTEGER NOT NULL DEFAULT 0, trend_group TEXT NOT NULL DEFAULT '',
      keyword TEXT NOT NULL DEFAULT '', observed_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS opportunity_radar_seen ON opportunity_radar_items(last_seen DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS opportunity_radar_history ON opportunity_radar_observations(listing_id, observed_at DESC)'),
  ]);
  const columns=await db.prepare("PRAGMA table_info(opportunity_radar_items)").all();
  if(!columns.results.some(c=>c.name==='catalog_id')){
    try{await db.prepare("ALTER TABLE opportunity_radar_items ADD COLUMN catalog_id TEXT NOT NULL DEFAULT ''").run();}
    catch(e){if(!/duplicate column name/i.test(e?.message||''))throw e;}
  }
  let needsScoreColumns = false;
  try { await db.prepare('SELECT category_interest_score,trend_signal_score,strategy_score FROM opportunity_radar_items LIMIT 0').all(); }
  catch (error) {
    if (/no such column/i.test(error?.message || '')) needsScoreColumns = true;
    else throw error;
  }
  if (needsScoreColumns) for (const sql of [
    'ALTER TABLE opportunity_radar_items ADD COLUMN category_interest_score INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE opportunity_radar_items ADD COLUMN trend_signal_score INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE opportunity_radar_items ADD COLUMN strategy_score INTEGER',
  ]) {
    try { await db.prepare(sql).run(); }
    catch (error) { if (!/duplicate column name/i.test(error?.message || '')) throw error; }
  }
}

export async function listOpportunityRadar(db,{dedupe=false}={}) {
  await ensureOpportunityRadar(db);
  const { results = [] } = await db.prepare(
    'SELECT * FROM opportunity_radar_items ORDER BY CASE status WHEN \'selected\' THEN 0 WHEN \'candidate\' THEN 1 ELSE 2 END, strategy_score DESC, last_seen DESC LIMIT '+(dedupe?500:100)
  ).all();
  const catalog=dedupe?new Set((await readSite(db)).products.flatMap(identityKeys)):null;
  const rows=dedupe?productGroups(results).flatMap(group=>{
    // Manual decisions survive. Hide duplicate pending sellers, not history or evidence.
    const decided=group.items.filter(row=>row.status!=='candidate');
    if(decided.length)return decided.slice(0,1);
    if([...group.keys].some(k=>catalog.has(k)))return [];
    return group.items.slice(0,1);
  }).slice(0,100):results;
  return rows.map(row => ({
    ...row,
    price_brl: (Number(row.price_cents) || 0) / 100,
    image_rights: row.image_rights || 'pending',
  }));
}

export async function listInternalOpportunitySignals(db, now = Date.now()) {
  const site = await readSite(db);
  const products = (site?.products || []).filter(product => product.visible && String(product.category || '').trim());
  const demand = await recentProductDemand(db, now);
  if (!demand) return { status: 'unavailable', source: 'MECCARTPLACE', window_days: 7, observed_at: now, categories: [] };

  const groups = new Map();
  let totalClicks = 0;
  for (const product of products) {
    const category = clean(product.category, 80);
    const clicks = Math.max(0, Number(demand.get(product.id) || 0));
    totalClicks += clicks;
    const group = groups.get(category) || { category, product_count: 0, clicks: 0, leader_name: '', leader_clicks: -1 };
    group.product_count++;
    group.clicks += clicks;
    if (clicks > group.leader_clicks) {
      group.leader_name = clean(product.name, 140);
      group.leader_clicks = clicks;
    }
    groups.set(category, group);
  }
  const categories = [...groups.values()]
    .map(group => ({ ...group, share_percent: totalClicks ? Math.round(group.clicks * 1000 / totalClicks) / 10 : 0 }))
    .sort((a, b) => b.clicks - a.clicks || a.category.localeCompare(b.category, 'pt-BR'));
  return {
    status: products.length ? 'ready' : 'empty_catalog',
    source: 'MECCARTPLACE',
    window_days: 7,
    observed_at: now,
    total_clicks: totalClicks,
    visible_products: products.length,
    categories_with_clicks: categories.filter(category => category.clicks > 0).length,
    categories,
  };
}

async function meliJson(url, token) {
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000), redirect: 'error',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw Error('MELI_RECONNECT');
    if (response.status === 429) throw Error('MELI_RATE_LIMIT');
    throw Error('MELI_SOURCE_FAILED');
  }
  return response.json();
}

function trendGroup(index) {
  if (index < 10) return 'Crescimento de buscas';
  if (index < 30) return 'Mais buscados';
  return 'Tendências populares';
}

function trendScore(item) {
  const offset = item.trend_group === 'Crescimento de buscas' ? item.trend_position - 1
    : item.trend_group === 'Mais buscados' ? item.trend_position - 11 : item.trend_position - 31;
  const base = item.trend_group === 'Crescimento de buscas' ? 90
    : item.trend_group === 'Mais buscados' ? 78 : 65;
  return Math.max(50, Math.round(base - Math.max(0, offset) / 20 * 15));
}

async function classifyWithAI(env, candidates, categories, products) {
  if (!env.GEMINI_API_KEY) throw Error('AI_UNAVAILABLE');
  if (!candidates.length || !categories.length) return [];
  const system = 'Você é a estrategista de curadoria da MECCARTPLACE. Avalie somente os anúncios e dados entregues. Selecione até 12 anúncios com coerência clara com as categorias e o posicionamento atual da marca. Não invente demanda, vendas, preço, comissão, reputação ou qualquer dado ausente. A nota 0 a 100 mede apenas aderência de categoria e marca, não chance de venda. Retorne JSON: {"picks":[{"listing_id":"id existente","brand_category":"categoria exata da lista","brand_fit_score":0,"fit_reason":"motivo curto baseado nos dados"}]}. Não aprove produtos nem imagens.';
  const prompt = JSON.stringify({ brand_categories: categories, current_catalog: products, candidates: candidates.map(item => ({
    listing_id: item.listing_id, title: item.title, category_path: item.category_path,
    keyword: item.keyword, trend_position: item.trend_position, trend_group: item.trend_group,
    price_cents: item.price_cents, sold_quantity: item.sold_quantity,
  })) });
  let lastError = 'AI_UNAVAILABLE';
  for (const model of MODEL_NAMES) {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      signal: AbortSignal.timeout(22000),
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
    });
    if (response.ok) {
      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw Error('AI_UNAVAILABLE');
      const parsed = JSON.parse(text);
      return Array.isArray(parsed?.picks) ? parsed.picks.slice(0, 12) : [];
    }
    lastError = 'AI_UNAVAILABLE';
    if (![404, 503].includes(response.status)) break;
  }
  throw Error(lastError);
}

export async function discoverOpportunities(env,{dedupe=false,access=currentAccessToken,source=meliJson,classify=classifyWithAI}={}) {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('DB_UNAVAILABLE');
  await ensureOpportunityRadar(db);
  const token = await access(env);
  const site = await readSite(db);
  const products = (site?.products || []).filter(p => p.visible).slice(0, 30);
  const categories = [...new Set(products.map(p => clean(p.category, 80)).filter(Boolean))];
  if (!categories.length) throw Error('CATALOG_EMPTY');
  const demand = await recentProductDemand(db).catch(() => null);
  const categoryTotals = new Map();
  const categoryCounts = new Map();
  for (const product of products) {
    const category = clean(product.category, 80);
    categoryTotals.set(category, (categoryTotals.get(category) || 0) + (demand?.get(product.id) || 0));
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
  }
  const categoryAverages = new Map([...categoryTotals].map(([category, total]) => [category, total / Math.max(1, categoryCounts.get(category) || 1)]));
  const maxCategoryClicks = Math.max(0, ...categoryAverages.values());
  const categoryClicks = new Map([...categoryAverages].map(([category, value]) => [category, maxCategoryClicks ? Math.round(100 * value / maxCategoryClicks) : 0]));
  const catalogEvidence = products.map(p => ({ name: clean(p.name, 100), category: clean(p.category, 80), clicks_7d: demand?.get(p.id) || 0 }));

  const trends = await source('https://api.mercadolibre.com/trends/MLB', token);
  if (!Array.isArray(trends) || !trends.length) throw Error('NO_TRENDS');
  const keywords = [];
  const seenTerms = new Set();
  trends.slice(0, 50).forEach((entry, index) => {
    const keyword = clean(entry?.keyword, 100);
    const key = keyword.toLocaleLowerCase('pt-BR');
    if (!keyword || seenTerms.has(key) || /https?:\/\//i.test(keyword)) return;
    seenTerms.add(key);
    keywords.push({ keyword, position: index + 1, group: trendGroup(index) });
  });
  const selectedTerms = keywords.filter(term => [1,2,3,4,11,12,13,14,31,32,33,34].includes(term.position));
  const searches = await Promise.allSettled(selectedTerms.map(async term => {
    const url = 'https://api.mercadolibre.com/sites/MLB/search?q=' + encodeURIComponent(term.keyword) + '&limit=5';
    const data = await source(url, token);
    return (data?.results || []).slice(0, 5).map(item => ({
      listing_id: clean(item.id, 32), title: clean(item.title, 240),
      category_id: clean(item.category_id, 24), category_path: '', keyword: term.keyword,
      trend_position: term.position, trend_group: term.group,
      price_cents: Math.round(Number(item.price || 0) * 100),
      sold_quantity: item.sold_quantity != null && Number.isFinite(Number(item.sold_quantity)) ? Number(item.sold_quantity) : null,
      listing_url: validWebUrl(item.permalink, ['mercadolivre.com.br', 'mercadolibre.com']),
      image_url: validWebUrl(item.thumbnail, ['mlstatic.com']), seller_id: clean(item.seller?.id, 24),
      catalog_id: /^MLB\d+$/.test(item.catalog_product_id||'')?item.catalog_product_id:'',
    })).filter(item => /^MLB\d+$/.test(item.listing_id) && item.title && item.listing_url && item.price_cents > 0);
  }));

  const byId = new Map();
  for (const result of searches) {
    if (result.status !== 'fulfilled') continue;
    for (const item of result.value) if (!byId.has(item.listing_id)) byId.set(item.listing_id, item);
  }
  const candidates = [...byId.values()].slice(0, 60);
  const categoryIds = [...new Set(candidates.map(x => x.category_id).filter(x => /^MLB\d+$/.test(x)))].slice(0, 12);
  const categoryData = await Promise.allSettled(categoryIds.map(id => source('https://api.mercadolibre.com/categories/' + id, token)));
  const categoryPaths = new Map();
  categoryData.forEach((result, index) => {
    if (result.status === 'fulfilled') categoryPaths.set(categoryIds[index], (result.value?.path_from_root || []).map(x => clean(x.name, 80)).filter(Boolean).join(' › '));
  });
  for (const item of candidates) item.category_path = categoryPaths.get(item.category_id) || 'Categoria ' + (item.category_id || 'não informada');

  const known=dedupe?new Set(site.products.flatMap(identityKeys)):null;
  const seenRows=dedupe?(await db.prepare('SELECT listing_id,title,catalog_id,status,brand_fit_score FROM opportunity_radar_items').all()).results:[];
  const pool=dedupe?productGroups([...seenRows,...candidates]).flatMap(group=>{
    if([...group.keys].some(k=>known.has(k)))return [];
    const recorded=group.items.find(x=>x.status);
    if(recorded)return recorded.status==='candidate'&&recorded.brand_fit_score==null?
      group.items.filter(x=>!x.status&&x.listing_id===recorded.listing_id).slice(0,1):[];
    return group.items.slice(0,1);
  }):candidates;
  let picks = [];
  let aiReviewed = false;
  try {
    picks = await classify(env, pool, categories, catalogEvidence);
    aiReviewed = Boolean(pool.length)||dedupe;
  }
  catch { /* preserve source observations; AI review can be retried in another run */ }
  const allowedCategories = new Set(categories.map(x => x.toLocaleLowerCase('pt-BR')));
  const picksById = new Map();
  for (const pick of picks) {
    const id = clean(pick?.listing_id, 32);
    const category = clean(pick?.brand_category, 80);
    const score = Number(pick?.brand_fit_score);
    if (candidateMapHas(pool, id) && allowedCategories.has(category.toLocaleLowerCase('pt-BR')) && pick?.brand_fit_score != null && Number.isFinite(score)) picksById.set(id, pick);
  }
  const now = Date.now();
  let saved = 0;
  for (const item of candidates) {
    const pick = picksById.get(item.listing_id);
    if(dedupe&&!pool.includes(item)&&!seenRows.some(row=>row.listing_id===item.listing_id))continue;
    const category = pick ? clean(pick.brand_category, 80) : '';
    const rawScore = Number(pick?.brand_fit_score);
    const fitScore = pick && pick.brand_fit_score != null && Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : null;
    const reason = pick ? clean(pick.fit_reason, 260) : '';
    const interestScore = pick ? (categoryClicks.get(category) || 0) : 0;
    const marketScore = trendScore(item);
    const strategyScore = fitScore == null ? null : Math.round(fitScore * 0.4 + marketScore * 0.35 + interestScore * 0.25);
    await db.prepare(`INSERT INTO opportunity_radar_items
      (listing_id,title,category_id,category_path,keyword,trend_position,trend_group,price_cents,sold_quantity,listing_url,image_url,seller_id,catalog_id,brand_category,brand_fit_score,category_interest_score,trend_signal_score,strategy_score,fit_reason,image_rights,status,first_seen,last_seen)
      VALUES(?,?,?,?,?,?,?,?,?,?,?, ?,?,?,?,?,?,?,?,'pending','candidate',?,?)
      ON CONFLICT(listing_id) DO UPDATE SET title=excluded.title,category_id=excluded.category_id,category_path=excluded.category_path,keyword=excluded.keyword,trend_position=excluded.trend_position,trend_group=excluded.trend_group,price_cents=excluded.price_cents,sold_quantity=excluded.sold_quantity,listing_url=excluded.listing_url,image_url=excluded.image_url,seller_id=excluded.seller_id,catalog_id=CASE WHEN excluded.catalog_id!='' THEN excluded.catalog_id ELSE opportunity_radar_items.catalog_id END,
      brand_category=CASE WHEN excluded.brand_fit_score IS NULL THEN opportunity_radar_items.brand_category ELSE excluded.brand_category END,
      brand_fit_score=COALESCE(excluded.brand_fit_score,opportunity_radar_items.brand_fit_score),
      category_interest_score=CASE WHEN excluded.brand_fit_score IS NULL THEN opportunity_radar_items.category_interest_score ELSE excluded.category_interest_score END,
      trend_signal_score=excluded.trend_signal_score,strategy_score=COALESCE(excluded.strategy_score,opportunity_radar_items.strategy_score),
      fit_reason=CASE WHEN excluded.brand_fit_score IS NULL THEN opportunity_radar_items.fit_reason ELSE excluded.fit_reason END,last_seen=excluded.last_seen`).bind(
      item.listing_id,item.title,item.category_id,item.category_path,item.keyword,item.trend_position,item.trend_group,item.price_cents,item.sold_quantity,item.listing_url,item.image_url,item.seller_id,item.catalog_id,category,fitScore,interestScore,marketScore,strategyScore,reason,now,now
    ).run();
    await db.prepare('INSERT INTO opportunity_radar_observations(id,listing_id,price_cents,trend_position,trend_group,keyword,observed_at) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), item.listing_id, item.price_cents, item.trend_position, item.trend_group, item.keyword, now).run();
    saved++;
  }
  await db.prepare('DELETE FROM opportunity_radar_observations WHERE observed_at < ?').bind(now - 180 * DAY).run();
  return { saved, recommendations: picksById.size, analyzed: candidates.length, terms: selectedTerms.length, aiReviewed, repeated: dedupe?candidates.length-pool.length:0, checkedAt: now };
}

function candidateMapHas(candidates, id) { return candidates.some(item => item.listing_id === id); }

export async function updateOpportunityStatus(db, listingId, status) {
  if (!/^MLB\d+$/.test(String(listingId || '')) || !['candidate', 'selected', 'discarded'].includes(status)) return false;
  const result = await db.prepare('UPDATE opportunity_radar_items SET status=? WHERE listing_id=?').bind(status, listingId).run();
  return Boolean(result?.meta?.changes);
}
