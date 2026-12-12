const statusEl = document.getElementById('partner-status');
const kpisEl = document.getElementById('partner-kpis');
const platformList = document.getElementById('platform-list');
const bestsellerList = document.getElementById('bestseller-list');
const messagesList = document.getElementById('partner-messages');
const platformForm = document.getElementById('platform-form');
const bestsellerForm = document.getElementById('bestseller-form');
const platformDrawer = document.getElementById('platform-drawer');
const evalBtn = document.getElementById('evaluate-bestsellers');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

let currentData = { platforms: [], bestsellers: [], messages: [] };
let platformFilter = 'all';
let bestsellerFilter = 'all';

const STATUS_LABELS = { active: 'Ativa', testing: 'Em teste', planned: 'Planejada', paused: 'Pausada' };
const READINESS_LABELS = {
  candidate: 'Candidato (afiliado)',
  validated: 'Validado em vendas',
  priority_stock: 'Prioridade estoque',
  discarded: 'Descartado',
};
const AGENT_LABELS = {
  partnerhunter: 'Gabriel · Parcerias',
  researcher: 'Pesquisadora · Curadoria',
  priceintel: 'Lucas · Preços',
  copywriter: 'Redatora & Social',
  analyst: 'Analista',
};

function parseReaisToCents(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, '').replace(/^R\$/i, '');
  if (!cleaned) return 0;
  const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

function makeKpi(label, value, hint) {
  const card = document.createElement('div');
  card.className = 'card partner-kpi';
  const lbl = document.createElement('span');
  lbl.className = 'hint';
  lbl.textContent = label;
  const val = document.createElement('strong');
  val.textContent = String(value);
  const sub = document.createElement('small');
  sub.className = 'hint';
  sub.textContent = hint;
  card.append(lbl, val, sub);
  return card;
}

function makeMeter(label, score) {
  const wrap = document.createElement('div');
  wrap.className = 'partner-meter';
  const top = document.createElement('div');
  top.className = 'partner-meter-head';
  const lbl = document.createElement('span');
  lbl.textContent = label;
  const num = document.createElement('strong');
  num.textContent = `${score}/100`;
  top.append(lbl, num);

  const track = document.createElement('div');
  track.className = 'partner-meter-track';
  const fill = document.createElement('div');
  fill.className = 'partner-meter-fill';
  fill.style.width = `${Math.max(0, Math.min(100, Number(score) || 0))}%`;
  track.append(fill);

  wrap.append(top, track);
  return wrap;
}

function renderKpis(data) {
  if (!kpisEl) return;
  const platforms = data.platforms || [];
  const bestsellers = data.bestsellers || [];
  const activeCount = platforms.filter(p => p.status === 'active').length;
  const testingCount = platforms.filter(p => p.status === 'testing' || p.status === 'planned').length;
  const stockCount = bestsellers.filter(b => b.stock_readiness === 'priority_stock').length;

  kpisEl.replaceChildren(
    makeKpi('Plataformas ativas', `${activeCount} / ${platforms.length}`, 'Canais operando com os agentes'),
    makeKpi('Em teste / planejadas', testingCount, 'Expansão de tráfego e afiliados'),
    makeKpi('Mais vendidos avaliados', bestsellers.length, 'Curadoria coerente da Pesquisadora'),
    makeKpi('Fila de estoque próprio', stockCount, 'Itens priorizados para estoque'),
  );
}

function render(data) {
  currentData = data;
  renderKpis(data);

  platformList.replaceChildren();
  const visiblePlatforms = (data.platforms || []).filter(pl => platformFilter === 'all' || pl.kind === platformFilter);
  for (const pl of visiblePlatforms) {
    const card = document.createElement('article');
    card.className = 'card partner-card';

    const head = document.createElement('div');
    head.className = 'panel-header';
    const title = document.createElement('h3');
    title.textContent = pl.name;
    const badge = document.createElement('span');
    badge.className = 'badge ' + (pl.status === 'active' ? 'bg-success-lt text-success' : pl.status === 'testing' ? 'bg-info-lt text-info' : 'bg-secondary-lt text-secondary');
    badge.textContent = STATUS_LABELS[pl.status] || pl.status;
    head.append(title, badge);

    const chips = document.createElement('div');
    chips.className = 'partner-chips';
    const kindChip = document.createElement('span');
    kindChip.className = 'partner-chip';
    kindChip.textContent = pl.kind === 'media' ? 'Mídia' : 'Marketplace';
    const agentChip = document.createElement('span');
    agentChip.className = 'partner-chip';
    agentChip.textContent = AGENT_LABELS[pl.assigned_agent] || pl.assigned_agent;
    const commChip = document.createElement('span');
    commChip.className = 'partner-chip';
    commChip.textContent = pl.commission_label || 'Modelo padrão';
    chips.append(kindChip, agentChip, commChip);

    const notes = document.createElement('p');
    notes.className = 'partner-notes';
    notes.textContent = pl.notes || 'Sem observações registradas.';

    const actions = document.createElement('div');
    actions.className = 'partner-card-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-sm btn-outline-secondary';
    editBtn.textContent = 'Editar';
    editBtn.addEventListener('click', () => {
      document.getElementById('pl-id').value = pl.id;
      document.getElementById('pl-name').value = pl.name;
      document.getElementById('pl-kind').value = pl.kind;
      document.getElementById('pl-status').value = pl.status;
      document.getElementById('pl-agent').value = pl.assigned_agent;
      document.getElementById('pl-commission').value = pl.commission_label || '';
      document.getElementById('pl-url').value = pl.affiliate_url || '';
      document.getElementById('pl-notes').value = pl.notes || '';
      if (platformDrawer) platformDrawer.open = true;
      document.getElementById('pl-name').focus();
    });
    actions.append(editBtn);

    if (pl.affiliate_url && /^https:\/\//i.test(pl.affiliate_url)) {
      const a = document.createElement('a');
      a.href = pl.affiliate_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'btn btn-sm btn-outline-primary';
      a.textContent = 'Abrir ↗';
      actions.append(a);
    }

    card.append(head, chips, notes, actions);
    platformList.append(card);
  }

  bestsellerList.replaceChildren();
  const items = (data.bestsellers || []).filter(item => bestsellerFilter === 'all' || item.stock_readiness === bestsellerFilter);
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = 'Nenhum item encontrado para este filtro. Use "Avaliar mais vendidos com a Pesquisadora (IA)" ou registre um novo produto.';
    bestsellerList.append(empty);
  }
  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'card partner-card';

    const head = document.createElement('div');
    head.className = 'panel-header';
    const title = document.createElement('h3');
    title.textContent = item.product_name;
    const badge = document.createElement('span');
    badge.className = 'badge ' + (item.stock_readiness === 'priority_stock' ? 'bg-success-lt text-success' : item.stock_readiness === 'validated' ? 'bg-info-lt text-info' : 'bg-secondary-lt text-secondary');
    badge.textContent = READINESS_LABELS[item.stock_readiness] || item.stock_readiness;
    head.append(title, badge);

    const chips = document.createElement('div');
    chips.className = 'partner-chips';
    const catChip = document.createElement('span');
    catChip.className = 'partner-chip';
    catChip.textContent = item.category;
    const srcChip = document.createElement('span');
    srcChip.className = 'partner-chip';
    srcChip.textContent = item.platform_id;
    const priceChip = document.createElement('span');
    priceChip.className = 'partner-chip';
    priceChip.textContent = item.avg_price_cents ? money.format(item.avg_price_cents / 100) : 'Ticket a definir';
    chips.append(catChip, srcChip, priceChip);

    const meters = document.createElement('div');
    meters.className = 'partner-meters';
    meters.append(
      makeMeter('Demanda', item.demand_score),
      makeMeter('Margem', item.margin_score)
    );

    const summary = document.createElement('p');
    summary.className = 'partner-notes';
    summary.textContent = item.evaluation_summary || 'Sem resumo de coerência.';

    const actions = document.createElement('div');
    actions.className = 'partner-card-actions';

    const promoteBtn = document.createElement('button');
    promoteBtn.type = 'button';
    promoteBtn.className = 'btn btn-sm btn-primary';
    promoteBtn.textContent = item.stock_readiness === 'priority_stock' ? 'Na fila de estoque' : 'Priorizar p/ estoque';
    promoteBtn.disabled = item.stock_readiness === 'priority_stock';
    promoteBtn.addEventListener('click', () => postAction({
      action: 'update_bestseller_status',
      id: item.id,
      stock_readiness: 'priority_stock',
      status: 'stock_queue',
    }));
    actions.append(promoteBtn);

    if (item.source_url && /^https:\/\//i.test(item.source_url)) {
      const a = document.createElement('a');
      a.href = item.source_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'btn btn-sm btn-outline-secondary';
      a.textContent = 'Anúncio ↗';
      actions.append(a);
    }

    card.append(head, chips, meters, summary, actions);
    bestsellerList.append(card);
  }

  messagesList.replaceChildren();
  const msgs = data.messages || [];
  if (!msgs.length) {
    const li = document.createElement('li');
    li.className = 'hint';
    li.textContent = 'Sem interações registradas entre Pesquisadora e Gabriel ainda.';
    messagesList.append(li);
  }
  for (const m of msgs) {
    const li = document.createElement('li');
    const when = new Date(m.created_at).toLocaleString('pt-BR');
    const head = document.createElement('div');
    head.className = 'partner-msg-head';
    const strong = document.createElement('strong');
    strong.textContent = m.topic;
    const meta = document.createElement('span');
    meta.className = 'hint';
    meta.textContent = `${m.from_agent} → ${m.to_agent} · ${when}`;
    head.append(strong, meta);
    const body = document.createElement('p');
    body.textContent = m.message;
    li.append(head, body);
    messagesList.append(li);
  }
}

function wireFilterGroup(containerId, onSelect) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-filter]');
    if (!btn) return;
    for (const b of container.querySelectorAll('button[data-filter]')) {
      b.className = b === btn ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-outline-secondary';
    }
    onSelect(btn.dataset.filter);
    render(currentData);
  });
}

async function load() {
  statusEl.textContent = 'Atualizando…';
  try {
    const r = await fetch('/admin/partner-data', { cache: 'no-store' });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Falha ao carregar');
    render(data);
    statusEl.textContent = `${(data.platforms || []).length} plataformas e ${(data.bestsellers || []).length} avaliações no catálogo.`;
  } catch (e) {
    statusEl.textContent = e.message || 'Erro ao carregar ecossistema.';
  }
}

async function postAction(body) {
  statusEl.textContent = 'Processando…';
  try {
    const r = await fetch('/admin/partner-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Falha ao executar ação.');
    render(data);
    statusEl.textContent = body.action === 'evaluate_ai'
      ? `Avaliação concluída (${data.evaluated || 0} nova(s) oportunidade(s) adicionada(s)).`
      : 'Atualizado com sucesso!';
  } catch (e) {
    statusEl.textContent = e.message || 'Erro ao salvar.';
  }
}

platformForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  await postAction({
    action: 'save_platform',
    id: document.getElementById('pl-id').value,
    name: document.getElementById('pl-name').value,
    kind: document.getElementById('pl-kind').value,
    status: document.getElementById('pl-status').value,
    assigned_agent: document.getElementById('pl-agent').value,
    commission_label: document.getElementById('pl-commission').value,
    affiliate_url: document.getElementById('pl-url').value,
    notes: document.getElementById('pl-notes').value,
  });
});

bestsellerForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  await postAction({
    action: 'save_bestseller',
    product_name: document.getElementById('bs-name').value,
    category: document.getElementById('bs-category').value,
    platform_id: document.getElementById('bs-platform').value,
    avg_price_cents: parseReaisToCents(document.getElementById('bs-price').value),
    demand_score: Number(document.getElementById('bs-demand').value || 70),
    margin_score: Number(document.getElementById('bs-margin').value || 70),
    stock_readiness: document.getElementById('bs-readiness').value,
    source_url: document.getElementById('bs-url').value,
    evaluation_summary: document.getElementById('bs-summary').value,
    status: 'approved_catalog',
  });
  bestsellerForm.reset();
});

evalBtn.addEventListener('click', async () => {
  evalBtn.disabled = true;
  await postAction({ action: 'evaluate_ai' });
  evalBtn.disabled = false;
});

wireFilterGroup('platform-filters', (val) => { platformFilter = val; });
wireFilterGroup('bestseller-filters', (val) => { bestsellerFilter = val; });
load();
