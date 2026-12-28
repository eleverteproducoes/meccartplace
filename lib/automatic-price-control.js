import { ensureErp } from './erp.js';

export const PRICE_CONTROL_PREVIEW = 'https://feature-control-theme.meccartplace.pages.dev';
const key = 'automatic_price_verification';

export async function automaticPricesEnabled(db,{requireExplicit=false}={}) {
  if (!db) throw Error('Banco indisponível');
  const row = await db.prepare('SELECT policy_value FROM company_policies WHERE policy_key=?').bind(key).first()
    .catch(error => {
      // Older databases may never have opened the ERP. No setting existed then.
      if (/no such table: (?:main\.)?company_policies\b/i.test(error?.message || '')) return null;
      throw error;
    });
  return requireExplicit?row?.policy_value==='1':row?.policy_value !== '0';
}

export async function setAutomaticPrices(db, enabled) {
  if (typeof enabled !== 'boolean') throw new TypeError('Estado inválido');
  await ensureErp(db);
  await db.prepare(`INSERT INTO company_policies(policy_key,policy_value,description) VALUES (?,?,'Verificação automática de preços')
    ON CONFLICT(policy_key) DO UPDATE SET policy_value=excluded.policy_value,updated_at=CURRENT_TIMESTAMP`)
    .bind(key, enabled ? '1' : '0').run();
}

// Only Preview's scheduled executors honor this Preview-only control.
export async function scheduledPricesAllowed(env) {
  return env.MELI_OAUTH_ORIGIN !== PRICE_CONTROL_PREVIEW || await automaticPricesEnabled(env.TRAFFIC_DB);
}

export async function collectorPaused(env, request) {
  const origin=new URL(request.url).origin,production=origin==='https://meccartplace.pages.dev';
  return (origin===PRICE_CONTROL_PREVIEW||production) && request.headers.get('x-price-sync-mode') !== 'manual' &&
    !await automaticPricesEnabled(env.TRAFFIC_DB,{requireExplicit:production});
}
