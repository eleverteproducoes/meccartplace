#!/usr/bin/env node
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const args = process.argv.slice(2);
const argVal = (prefix) => (args.find(a => a.startsWith(prefix)) || '').slice(prefix.length);
const preview = 'https://feature-control-theme.meccartplace.pages.dev';
const urlArgs = args.filter(a => a === '--url' || a.startsWith('--url='));
const base = (urlArgs[0] ? argVal('--url=') : preview).replace(/\/+$/, '');
if (urlArgs.length > 1 || base !== preview) {
  console.error('O coletor de testes aceita somente: ' + preview);
  process.exit(2);
}
const auto = args.includes('--auto');
let syncKey = argVal('--key=') || process.env.MECCART_SYNC_KEY || '';

if (!syncKey) {
  const rl = readline.createInterface({ input, output });
  syncKey = (await rl.question('Digite a SYNC_PRICE_KEY: ')).trim();
  rl.close();
}
if (!syncKey) {
  console.error('SYNC_PRICE_KEY nao informada.');
  process.exit(1);
}

const apiHeaders = { 'x-sync-key': syncKey, 'x-price-sync-mode': auto ? 'automatic' : 'manual' };
const browserHeaders = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9',
};

function extractPriceCents(html, productName) {
  const tokens = String(productName || '').split(/\s+/).filter(w => w.length >= 4 && !/^(para|energia|parfum|agua|100ml|20w)$/i.test(w));
  const rawKw = tokens.length >= 2 ? tokens[1] : (tokens[0] || '');
  const kw = rawKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  if (kw) {
    const social = html.match(new RegExp(`poly-card[\\s\\S]{0,1800}?${kw}[\\s\\S]{0,1800}?poly-price__current[\\s\\S]{0,600}?andes-money-amount__fraction[^>]*>([\\d\\.]+)<\\/span>(?:[\\s\\S]{0,160}?andes-money-amount__cents[^>]*>(\\d{2})<\\/span>)?`, 'i'));
    if (social) return Number(social[1].replace(/\./g, '')) * 100 + Number(social[2] || '0');
  }

  const pdp = html.match(/ui-pdp-price__second-line[\s\S]{0,800}?andes-money-amount__fraction[^>]*>([\d\.]+)<\/span>(?:[\s\S]{0,160}?andes-money-amount__cents[^>]*>(\d{2})<\/span>)?/i);
  if (pdp) return Number(pdp[1].replace(/\./g, '')) * 100 + Number(pdp[2] || '0');

  return 0;
}

console.log(`1/3 Buscando produtos em ${base}/api/sync-prices...`);
const listRes = await fetch(`${base}/api/sync-prices`, { headers: apiHeaders, redirect: 'error', signal: AbortSignal.timeout(20000) });
if (!listRes.ok) throw new Error(`HTTP ${listRes.status} ao buscar produtos`);
const { products = [], paused = false } = await listRes.json();
if (paused) { console.log('Verificação automática de preços pausada no painel.'); process.exit(0); }
if (!products.length) {
  console.log('Nenhum produto visivel.');
  process.exit(0);
}

console.log('2/3 Coletando precos reais...');
const items = [];
for (const p of products) {
  try {
    const res = await fetch(p.link, { headers: browserHeaders, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    const html = await res.text();
    const cents = extractPriceCents(html, p.name);
    if (cents > 0) {
      console.log(`  OK  ${p.name} -> R$ ${(cents / 100).toFixed(2).replace('.', ',')}`);
      items.push({ id: p.id, link: p.link, amount: cents });
    } else {
      console.log(`  --  ${p.name} -> preco nao encontrado`);
    }
  } catch (err) {
    console.log(`  ERR ${p.name} -> ${err.message}`);
  }
}

if (!items.length) process.exit(0);

if (!auto) {
  const rl = readline.createInterface({ input, output });
  const ans = (await rl.question(`\nEnviar ${items.length} preco(s) para ${base}? (S/n) `)).trim();
  rl.close();
  if (/^n/i.test(ans)) process.exit(0);
}

console.log(`3/3 Sincronizando com ${base}/api/sync-prices...`);
const postRes = await fetch(`${base}/api/sync-prices`, {
  method: 'POST',
  redirect: 'error',
  headers: { ...apiHeaders, 'Content-Type': 'application/json' },
  body: JSON.stringify({ items }),
  signal: AbortSignal.timeout(20000),
});
const out = await postRes.json();
if (out.paused) { console.log('Verificação pausada antes da sincronização; lote não enviado.'); process.exit(0); }
if (!postRes.ok) throw new Error(out.error || `HTTP ${postRes.status}`);
console.log(`Concluido! ${out.saved} produto(s) atualizado(s) no D1.`);
