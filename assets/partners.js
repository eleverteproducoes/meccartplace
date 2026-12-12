const statusEl = document.getElementById('partner-status');
const platformList = document.getElementById('platform-list');
const bestsellerList = document.getElementById('bestseller-list');
const messagesList = document.getElementById('partner-messages');
const platformForm = document.getElementById('platform-form');
const bestsellerForm = document.getElementById('bestseller-form');
const evalBtn = document.getElementById('evaluate-bestsellers');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const STATUS_LABELS = { active: 'Ativa', testing: 'Em teste', planned: 'Planejada', paused: 'Pausada' };
const READINESS_LABELS = {
  candidate: 'Candidato (teste afiliado)',
  validated: 'Validado em vendas',
  priority_stock: 'Prioridade para estoque próprio',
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

function render(data) {
  platformList.replaceChildren();
  for (const pl of data.platforms || []) {
    const card = document.createElement('article');
    card.className = 'card panel';

    const head = document.createElement('div');
    head.className = 'panel-header';
    const title = document.createElement('h3');
    title.textContent = pl.name;
    const badge = document.createElement('span');
    badge.className = 'badge ' + (pl.status === 'active' ? 'bg-success-lt text-success' : pl.status === 'testing' ? 'bg-info-lt text-info' : 'bg-secondary-lt text-secondary');
    badge.textContent = STATUS_LABELS[pl.status] || pl.status;
    head.append(title, badge);

    const meta = document.createElement('p');
    meta.className = 'hint';
    meta.textContent = `${pl.kind === 'media' ? 'Mídia' : 'Marketplace'} · Agente: ${AGENT_LABELS[pl.assigned_agent] || pl.assigned_agent} · ${pl.commission_label || 'Sem taxa informada'}`;

    const notes = document.createElement('p');
    notes.textContent = pl.notes || 'Sem observações.';

    const actions = document.createElement('div');
    actions.className = 'quick-actions';
    actions.style.marginBottom = '0';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-outline-secondary';
    editBtn.textContent = 'Carregar no formulário';
    editBtn.addEventListener('click', () => {
      document.getElementById('pl-id').value = pl.id;
      document.getElementById('pl-name').value = pl.name;
      document.getElementById('pl-kind').value = pl.kind;
      document.getElementById('pl-status').value = pl.status;
      document.getElementById('pl-agent').value = pl.assigned_agent;
      document.getElementById('pl-commission').value = pl.commission_label || '';
      document.getElementById('pl-url').value = pl.affiliate_url || '';
      document.getElementById('pl-notes').value = pl.notes || '';
      document.getElementById('pl-name').focus();
    });
    actions.append(editBtn);

    if (pl.affiliate_url && /^https:\/\//i.test(pl.affiliate_url)) {
      const a = document.createElement('a');
      a.href = pl.affiliate_url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.className = 'btn btn-outline-primary';
      a.textContent = 'Abrir plataforma';
      actions.append(a);
    }

    card.append(head, meta, notes, actions);
    platformList.append(card);
  }

  bestsellerList.replaceChildren();
  const items = data.bestsellers || [];
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = 'Nenhuma avaliação registrada ainda. Clique em "Avaliar mais vendidos com a Pesquisadora (IA)" ou adicione manualmente acima.';
    bestsellerList.append(empty);
  }
  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'card panel';

    const head = document.createElement('div');
    head.className = 'panel-header';
    const title = document.createElement('h3');
    title.textContent = item.product_name;
    const badge = document.createElement('span');
    badge.className = 'badge ' + (item.stock_readiness === 'priority_stock' ? 'bg-success-lt text-success' : item.stock_readiness === 'validated' ? 'bg-info-lt text-info' : 'bg-secondary-lt text-secondary');
    badge.textContent = READINESS_LABELS[item.stock_readiness] || item.stock_readiness;
    head.append(title, badge);

    const meta = document.createElement('p');
    meta.className = 'hint';
    const priceText = item.avg_price_cents ? money.format(item.avg_price_cents / 100) : 'Ticket a definir';
    meta.textContent = `${item.category} · Origem: ${item.platform_id} · ${priceText} · Demanda ${item.demand_score}/100 · Margem ${item.margin_score}/100`;

    const summary = document.createElement('p');
    summary.textContent = item.evaluation_summary || 'Sem resumo de coerência.';

    const actions = document.createElement('div');
    actions.className = 'quick-actions';
    actions.style.marginBottom = '0';

    const promoteBtn = document.createElement('button');
    promoteBtn.type = 'button';
    promoteBtn.className = 'btn btn-primary';
    promoteBtn.textContent = item.stock_readiness === 'priority_stock' ? 'Já na fila de estoque' : 'Priorizar para estoque próprio';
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
      a.className = 'btn btn-outline-secondary';
      a.textContent = 'Ver anúncio';
      actions.append(a);
    }

    card.append(head, meta, summary, actions);
    bestsellerList.append(card);
  }

  messagesList.replaceChildren();
  const msgs = data.messages || [];
  if (!msgs.length) {
    const li = document.createElement('li');
    li.textContent = 'Sem interações registradas entre Pesquisadora e Gabriel ainda.';
    messagesList.append(li);
  }
  for (const m of msgs) {
    const li = document.createElement('li');
    const when = new Date(m.created_at).toLocaleString('pt-BR');
    const strong = document.createElement('strong');
    strong.textContent = `${m.topic} (${m.from_agent} → ${m.to_agent} · ${when}): `;
    li.append(strong, document.createTextNode(m.message));
    messagesList.append(li);
  }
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

load();
