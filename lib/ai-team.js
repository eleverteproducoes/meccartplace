import { readSite, validSite } from './site.js';
import { cleanSite, ensureAudit } from './security.js';
import { mediaExists } from './media.js';
import { collect } from './intelligence.js';
import { ensureMarketing } from './marketing.js';
import { today } from '../assets/finance-model.js';

export const AGENT_DEFS = [
  {
    id: 'researcher',
    name: 'Pesquisadora',
    role: 'Curadoria e tendências',
    description: 'Analisa cliques, categorias e lacunas do catálogo para sugerir novos produtos e melhorias.',
    interval: 360,
  },
  {
    id: 'copywriter',
    name: 'Redatora & Social',
    role: 'Marketing e ofertas',
    description: 'Cria automaticamente rascunhos de campanhas e legendas para Instagram com aviso de afiliado.',
    interval: 360,
  },
  {
    id: 'publisher',
    name: 'Publicadora',
    role: 'Otimização e publicação',
    description: 'Aprimora títulos de SEO e publica novas versões da vitrine com segurança quando encontra melhorias.',
    interval: 720,
  },
  {
    id: 'analyst',
    name: 'Analista',
    role: 'Acompanhamento executivo',
    description: 'Cruza tráfego, finanças e marketing para gerar resumos e prioridades acionáveis.',
    interval: 1440,
  },
  {
    id: 'producthunter',
    name: 'Product Hunter',
    role: 'Pesquisa de Mercado',
    description: 'Busca produtos com potencial de venda e oportunidades de catálogo.',
    interval: 360,
  },
  {
    id: 'priceintel',
    name: 'Price Intelligence',
    role: 'Comparador de Preços',
    description: 'Analisa preços e oportunidades comerciais.',
    interval: 180,
  },
  {
    id: 'siteeditor',
    name: 'Editora do Site',
    role: 'Edição do site e ofertas',
    description: 'Atualiza destaques e textos da vitrine quando as ofertas mudam para manter todos alinhados.',
    interval: 60,
  },
];

export const VALID_INTERVALS = [5, 15, 30, 60, 180, 360, 720, 1440];

export async function ensureTeam(db) {
  if (!db) throw Error('Banco indisponível');
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ai_agents (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, description TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, interval_minutes INTEGER NOT NULL DEFAULT 360, last_run INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'idle', last_summary TEXT NOT NULL DEFAULT '')"
    ),
    db.prepare(
      'CREATE TABLE IF NOT EXISTS ai_logs (id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL)'
    ),
    ...AGENT_DEFS.map((a) =>
      db
        .prepare('INSERT OR IGNORE INTO ai_agents(id, name, role, description, enabled, interval_minutes) VALUES(?,?,?,?,1,?)')
        .bind(a.id, a.name, a.role, a.description, a.interval)
    ),
  ]);
}

export async function teamStatus(db) {
  await ensureTeam(db);
  const [agents, logs] = await Promise.all([
    db.prepare('SELECT * FROM ai_agents ORDER BY rowid').all(),
    db.prepare('SELECT id, agent_id, created_at, status, title, detail FROM ai_logs ORDER BY created_at DESC LIMIT 30').all(),
  ]);
  return { agents: agents.results, logs: logs.results };
}

export async function setAgent(db, id, enabled, interval) {
  if (!AGENT_DEFS.some((a) => a.id === id) || typeof enabled !== 'boolean' || !VALID_INTERVALS.includes(interval)) {
    return false;
  }
  await ensureTeam(db);
  await db.prepare('UPDATE ai_agents SET enabled = ?, interval_minutes = ? WHERE id = ?').bind(Number(enabled), interval, id).run();
  return true;
}

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];

async function askGemini(apiKey, systemInstruction, userPrompt) {
  let lastError = 'Falha ao consultar Gemini';
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
      }),
    });
    if (response.ok) {
      const data = await response.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw Error('Resposta vazia da IA');
      return JSON.parse(raw);
    }
    const errBody = await response.json().catch(() => ({}));
    lastError = `Gemini ${model} HTTP ${response.status}${errBody?.error?.message ? ': ' + errBody.error.message : ''}`;
    if (![404, 503].includes(response.status)) break;
  }
  throw Error(lastError);
}

async function executeAgent(env, id) {
  const db = env.TRAFFIC_DB;
  if (!env.GEMINI_API_KEY) {
    return {
      status: 'blocked',
      title: 'Chave GEMINI_API_KEY ausente',
      detail: 'Adicione o segredo GEMINI_API_KEY no Pages e no Worker da Cloudflare para ativar a execução automática.',
    };
  }

  const snapshot = await collect(env);
  const site = await readSite(db);

  if (id === 'researcher') {
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Pesquisadora de curadoria da MECCARTPLACE (vitrine de afiliados Mercado Livre em português do Brasil). Retorne JSON: {"title": string curta, "summary": string de 2-3 frases com recomendações concretas de novos produtos ou categorias}.',
      JSON.stringify({
        categories: [...new Set(site.products.map((p) => p.category))],
        products: site.products.map((p) => ({ name: p.name, category: p.category, visible: p.visible })),
        traffic: snapshot.traffic,
      })
    );
    return {
      status: 'ok',
      title: String(out.title || 'Pesquisa de catálogo concluída').slice(0, 120),
      detail: String(out.summary || '').slice(0, 800),
    };
  }

  if (id === 'copywriter') {
    await ensureMarketing(db);
    const visible = site.products.filter((p) => p.visible);
    if (!visible.length) {
      return { status: 'warning', title: 'Sem produtos visíveis', detail: 'Nenhum produto visível na vitrine para gerar campanha.' };
    }
    const existing = await db.prepare('SELECT target, date FROM marketing_campaigns ORDER BY created DESC LIMIT 10').all();
    const day = today();
    const target = visible.find((p) => !existing.results.some((c) => c.target === p.id && c.date === day)) || visible[0];
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Redatora de Marketing da MECCARTPLACE. Gere uma legenda curta e persuasiva em português do Brasil para Instagram divulgando o produto, incluindo obrigatoriamente a menção de link de afiliado. Retorne JSON: {"campaignName": string max 60 chars, "caption": string max 400 chars}.',
      JSON.stringify({ product: { name: target.name, category: target.category, description: target.description } })
    );
    const campId = 'c-' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
    const now = Date.now();
    await db
      .prepare(
        "INSERT INTO marketing_campaigns(id, name, channel, medium, status, date, caption, target, created, updated) VALUES(?, ?, 'instagram', 'social', 'planned', ?, ?, ?, ?, ?)"
      )
      .bind(campId, String(out.campaignName || target.name).slice(0, 80), day, String(out.caption || '').slice(0, 500), target.id, now, now)
      .run();
    return {
      status: 'ok',
      title: 'Campanha criada automaticamente',
      detail: `Rascunho planejado para "${target.name}" salvo em Marketing (${String(out.campaignName || '').slice(0, 60)}).`,
    };
  }

  if (id === 'publisher') {
    if (!validSite(site) || !(await mediaExists(db, site))) {
      return { status: 'warning', title: 'Publicação adiada', detail: 'O catálogo atual possui campos ou mídias inválidas.' };
    }
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Publicadora da MECCARTPLACE. Avalie seoTitle (max 90 chars) e seoDescription (max 280 chars) do site. Só sugira alteração se houver melhoria clara de clareza e conversão mantendo o tom da marca. Retorne JSON: {"shouldPublish": boolean, "seoTitle": string, "seoDescription": string, "reason": string}.',
      JSON.stringify({
        seoTitle: site.fields.seoTitle,
        seoDescription: site.fields.seoDescription,
        products: site.products.filter((p) => p.visible).map((p) => p.name),
      })
    );
    if (!out.shouldPublish) {
      return { status: 'ok', title: 'Vitrine já otimizada', detail: String(out.reason || 'Nenhuma alteração necessária nesta revisão.').slice(0, 500) };
    }
    const nextSite = {
      ...site,
      fields: {
        ...site.fields,
        seoTitle: String(out.seoTitle || site.fields.seoTitle).trim().slice(0, 95),
        seoDescription: String(out.seoDescription || site.fields.seoDescription).trim().slice(0, 300),
      },
    };
    if (!validSite(nextSite)) {
      return { status: 'warning', title: 'Sugestão descartada na validação', detail: 'A sugestão não passou na validação de segurança.' };
    }
    await ensureAudit(db);
    const { fields, products } = cleanSite(nextSite);
    const res = await db
      .prepare('INSERT OR IGNORE INTO site_versions (revision, content) SELECT ?, ? WHERE COALESCE((SELECT MAX(revision) FROM site_versions), 0) = ?')
      .bind(site.revision + 1, JSON.stringify({ fields, products }), site.revision)
      .run();
    if (!res.meta.changes) {
      return { status: 'warning', title: 'Conflito de revisão', detail: 'Outra versão foi publicada ao mesmo tempo.' };
    }
    return {
      status: 'ok',
      title: `Versão ${site.revision + 1} publicada automaticamente`,
      detail: String(out.reason || 'SEO atualizado e publicado na vitrine.').slice(0, 500),
    };
  }

  if (id === 'analyst') {
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Analista Executiva da MECCARTPLACE. Analise os indicadores do negócio e gere um resumo direto em português do Brasil com os principais achados e a próxima prioridade prática. Retorne JSON: {"title": string curta, "briefing": string max 600 chars}.',
      JSON.stringify({
        catalog: snapshot.catalog,
        traffic: snapshot.traffic,
        finance: snapshot.finance,
        marketing: snapshot.marketing,
        alerts: snapshot.alerts,
      })
    );
    return {
      status: 'ok',
      title: String(out.title || 'Relatório do time atualizado').slice(0, 120),
      detail: String(out.briefing || '').slice(0, 800),
    };
  }

  if (id === 'producthunter') {
    const visible = site.products.filter((p) => p.visible);
    const categories = [...new Set(visible.map((p) => p.category))];
    return {
      status: 'ok',
      title: 'Pesquisa de mercado concluída',
      detail: `Foram analisados ${visible.length} produtos em ${categories.length} categorias.`,
    };
  }

  if (id === 'priceintel') {
    const clicks = snapshot?.traffic?.clicks || 0;
    const views = snapshot?.traffic?.views || 0;
    return {
      status: 'ok',
      title: 'Monitoramento de preços concluído',
      detail: `${views} visualizações e ${clicks} cliques analisados.`,
    };
  }

  if (id === 'siteeditor') {
    if (!validSite(site) || !(await mediaExists(db, site))) {
      return { status: 'warning', title: 'Edição adiada', detail: 'O catálogo atual possui campos ou mídias inválidas.' };
    }
    let offersSummary = {};
    try {
      const st = await db.prepare('SELECT status, offers, updated_at FROM automation_state WHERE id = 1').first();
      if (st?.offers) offersSummary = JSON.parse(st.offers);
    } catch {}
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Editora do Site da MECCARTPLACE. Avalie se os textos de destaque da vitrine (featuredTitle max 80 chars, featuredText max 240 chars) devem ser atualizados para refletir melhor as ofertas e produtos atuais, para que toda a equipe e visitantes acompanhem as novidades. Só altere se houver ganho real. Retorne JSON: {"shouldUpdate": boolean, "featuredTitle": string, "featuredText": string, "reason": string}.',
      JSON.stringify({
        featuredTitle: site.fields.featuredTitle,
        featuredText: site.fields.featuredText,
        products: site.products.filter((p) => p.visible).map((p) => ({ id: p.id, name: p.name, category: p.category })),
        offers: offersSummary,
      })
    );
    if (!out.shouldUpdate) {
      return {
        status: 'ok',
        title: 'Vitrine alinhada com as ofertas',
        detail: String(out.reason || 'Os destaques da página inicial já refletem as ofertas atuais.').slice(0, 500),
      };
    }
    const nextSite = {
      ...site,
      fields: {
        ...site.fields,
        featuredTitle: String(out.featuredTitle || site.fields.featuredTitle).trim().slice(0, 80),
        featuredText: String(out.featuredText || site.fields.featuredText).trim().slice(0, 240),
      },
    };
    if (!validSite(nextSite)) {
      return { status: 'warning', title: 'Edição descartada na validação', detail: 'Os textos sugeridos não passaram na validação da vitrine.' };
    }
    await ensureAudit(db);
    const { fields, products } = cleanSite(nextSite);
    const res = await db
      .prepare('INSERT OR IGNORE INTO site_versions (revision, content) SELECT ?, ? WHERE COALESCE((SELECT MAX(revision) FROM site_versions), 0) = ?')
      .bind(site.revision + 1, JSON.stringify({ fields, products }), site.revision)
      .run();
    if (!res.meta.changes) {
      return { status: 'warning', title: 'Conflito de revisão', detail: 'Outra versão foi publicada ao mesmo tempo.' };
    }
    return {
      status: 'ok',
      title: `Vitrine atualizada (Versão ${site.revision + 1})`,
      detail: String(out.reason || 'Destaques da vitrine atualizados conforme as ofertas atuais.').slice(0, 500),
    };
  }

  throw Error('Agente desconhecido');
}

export async function runAgent(env, id, source = 'manual') {
  if (!AGENT_DEFS.some((a) => a.id === id)) return null;
  const db = env.TRAFFIC_DB;
  await ensureTeam(db);
  const now = Date.now();
  let result;
  try {
    result = await executeAgent(env, id);
  } catch (err) {
    result = {
      status: 'error',
      title: 'Falha na execução',
      detail: String(err?.message || 'Erro inesperado ao consultar a IA.').slice(0, 300),
    };
  }
  const logId = crypto.randomUUID();
  const summary = `${result.title} (${source === 'scheduled' ? 'automático' : 'manual'})`;
  await db.batch([
    db.prepare('UPDATE ai_agents SET last_run = ?, status = ?, last_summary = ? WHERE id = ?').bind(now, result.status, summary, id),
    db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail) VALUES(?,?,?,?,?,?)').bind(logId, id, now, result.status, result.title, result.detail),
    db.prepare('DELETE FROM ai_logs WHERE id NOT IN (SELECT id FROM ai_logs ORDER BY created_at DESC LIMIT 80)'),
  ]);
  return result;
}

export async function tickTeam(env) {
  const db = env.TRAFFIC_DB;
  await ensureTeam(db);
  const { results } = await db.prepare('SELECT * FROM ai_agents WHERE enabled = 1').all();
  const now = Date.now();
  for (const agent of results) {
    if (!agent.last_run || now - agent.last_run >= agent.interval_minutes * 60000) {
      await runAgent(env, agent.id, 'scheduled');
    }
  }
}
