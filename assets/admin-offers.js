const button = document.getElementById('check-offers');
const refreshCompare = document.getElementById('refresh-compare');
const status = document.getElementById('offer-status');
const compareStatus = document.getElementById('offer-compare-status');
const compareList = document.getElementById('offer-compare-list');
const rows = document.getElementById('offer-rows');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const SOURCE_LABELS = {
  magalu: 'Magalu',
  facebook: 'Facebook / Meta',
  mercadolivre: 'Mercado Livre',
  manual: 'Conferência manual',
  official: 'Monitor oficial',
};

function parseReaisToCents(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, '').replace(/^R\$/i, '');
  if (!cleaned) return 0;
  const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

function safeHttps(url) {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url) ? url : '';
}

function renderCompare(offers) {
  if (!compareList) return;
  compareList.replaceChildren();
  let withCompare = 0;

  for (const item of offers) {
    const card = document.createElement('article');
    card.className = 'card panel';

    const head = document.createElement('div');
    head.className = 'panel-header';
    const title = document.createElement('h3');
    title.textContent = item.name || item.id;
    head.append(title);

    const badge = document.createElement('span');
    badge.className = 'badge ' + (item.price ? 'bg-success-lt text-success' : 'bg-warning-lt text-warning');
    badge.textContent = item.price ? `${money.format(item.price / 100)} (${SOURCE_LABELS[item.source] || item.source || 'Conferido'})` : 'Sem preço recente';
    head.append(badge);
    card.append(head);

    const comp = item.comparison || { sources: [], bestSource: '', bestAmount: 0, spreadCents: 0 };
    const sources = Array.isArray(comp.sources) ? comp.sources : [];
    if (sources.length) withCompare++;

    const list = document.createElement('div');
    list.className = 'hint';
    if (!sources.length) {
      list.textContent = 'Nenhuma cotação registrada nos últimos 7 dias.';
    } else {
      const ul = document.createElement('ul');
      ul.style.margin = '0';
      ul.style.paddingLeft = '18px';
      for (const s of sources) {
        const li = document.createElement('li');
        const isBest = comp.bestSource === s.source && sources.length > 1;
        const label = document.createElement('strong');
        label.textContent = (SOURCE_LABELS[s.source] || s.label || s.source) + ': ';
        li.append(label, document.createTextNode(money.format(s.amount / 100) + (isBest ? ' (menor preço) ' : ' ')));
        const ref = safeHttps(s.referenceUrl);
        if (ref) {
          const a = document.createElement('a');
          a.href = ref;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = 'ver link';
          li.append(a);
        }
        if (s.note) li.append(document.createTextNode(' · ' + s.note));
        ul.append(li);
      }
      list.append(ul);
      if (comp.spreadCents > 0) {
        const diff = document.createElement('p');
        diff.style.margin = '6px 0 0';
        diff.textContent = `Diferença entre fontes: ${money.format(comp.spreadCents / 100)}`;
        list.append(diff);
      }
    }
    card.append(list);
    const referenceStates = { available:'compatível com a cotação', changed:'preço mudou', gone:'anúncio não encontrado',
      unavailable:'indisponibilidade informada pelo anúncio', unknown:'inconclusiva', unsupported:'fonte sem suporte à verificação automática' };
    if (item.referenceChecks?.length) {
      const checks = document.createElement('ul');
      for (const check of item.referenceChecks) {
        const li = document.createElement('li');
        const date = new Date(check.checkedAt).toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo' });
        li.textContent = `${check.listing ? 'Anúncio da vitrine' : 'Referência comparativa'} · ${referenceStates[check.result] || 'inconclusiva'} · ${date}`;
        checks.append(li);
      }
      card.append(checks);
    }
    const usage = document.createElement('p');
    usage.className = 'hint';
    usage.textContent = 'Só a cotação do anúncio da vitrine pode entrar nos criativos. Para vincular uma fonte, use o link exato da vitrine como referência.';
    card.append(usage);

    const form = document.createElement('form');
    form.className = 'quick-actions';
    form.style.marginTop = '10px';
    form.style.marginBottom = '0';

    const srcSelect = document.createElement('select');
    srcSelect.className = 'form-select';
    srcSelect.setAttribute('aria-label', 'Fonte da cotação');
    for (const [val, label] of [['magalu', 'Magalu'], ['facebook', 'Facebook / Meta'], ['mercadolivre', 'Mercado Livre'], ['manual', 'Conferência manual']]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      srcSelect.append(opt);
    }

    const priceInput = document.createElement('input');
    priceInput.type = 'text';
    priceInput.className = 'form-control';
    priceInput.placeholder = 'Preço (ex: 149,90)';
    priceInput.required = true;

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'form-control';
    urlInput.placeholder = 'Link referência https://... (opcional)';

    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'form-control';
    noteInput.placeholder = 'Obs. (ex: cupom, anúncio)';
    noteInput.maxLength = 160;

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = 'Registrar preço';

    const msg = document.createElement('span');
    msg.className = 'hint';

    form.append(srcSelect, priceInput, urlInput, noteInput, submitBtn, msg);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const amount = parseReaisToCents(priceInput.value);
      if (!amount) {
        msg.textContent = 'Informe um preço válido.';
        return;
      }
      submitBtn.disabled = true;
      msg.textContent = 'Salvando…';
      try {
        const res = await fetch('/admin/offer-history?product=' + encodeURIComponent(item.id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: crypto.randomUUID(),
            amount,
            source: srcSelect.value,
            referenceUrl: urlInput.value.trim(),
            note: noteInput.value.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Error(data.error || 'Falha ao salvar');
        priceInput.value = '';
        noteInput.value = '';
        msg.textContent = 'Registrado!';
        await load();
      } catch (err) {
        msg.textContent = err.message || 'Erro ao salvar.';
      } finally {
        submitBtn.disabled = false;
      }
    });

    card.append(form);
    compareList.append(card);
  }

  if (compareStatus) {
    compareStatus.textContent = `${withCompare}/${offers.length} produtos com cotação recente · ${new Date().toLocaleTimeString('pt-BR')}`;
  }
}

async function load() {
  if (button) button.disabled = true;
  if (refreshCompare) refreshCompare.disabled = true;
  if (status) status.textContent = 'Consultando…';
  try {
    const [s, o, h] = await Promise.all([
      fetch('/admin/site', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw Error(); return r.json(); }),
      fetch('/api/offers', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw Error(); return r.json(); }),
      fetch('/admin/offer-health', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : { offers: [] }).catch(() => ({ offers: [] })),
    ]);

    const healthMap = new Map((h.offers || []).map(item => [item.id, item]));
    if (rows) rows.replaceChildren();
    let count = 0;

    for (const p of s.products || []) {
      if (!p.visible) continue;
      const official = o.offers?.[p.id];
      const health = healthMap.get(p.id);
      const verifiedAmount = health?.price ? health.price / 100 : (official && Number.isFinite(official.price) ? official.price : 0);
      const sourceLabel = health?.source ? (SOURCE_LABELS[health.source] || health.source) : (official ? 'Monitor oficial' : 'Pendente');

      if (rows) {
        const row = rows.insertRow();
        row.insertCell().textContent = p.name;
        row.insertCell().textContent = verifiedAmount ? money.format(verifiedAmount) : 'Não verificada';
        row.insertCell().textContent = verifiedAmount ? sourceLabel : 'Sem conferência recente';
        const cell = row.insertCell();
        const link = safeHttps(official?.link) || safeHttps(p.link);
        if (link) {
          const a = document.createElement('a');
          a.href = link;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = 'Abrir oferta';
          cell.append(a);
          if (verifiedAmount) count++;
        } else {
          cell.textContent = 'Sem link válido';
        }
      }
    }

    if (status) status.textContent = `${count} ofertas conferidas · ${new Date().toLocaleTimeString('pt-BR')}`;
    if (Array.isArray(h.offers) && h.offers.length) renderCompare(h.offers);
  } catch {
    if (rows) rows.replaceChildren();
    if (status) status.textContent = 'Não foi possível consultar as ofertas.';
    if (compareStatus) compareStatus.textContent = 'Não foi possível carregar o comparativo.';
  } finally {
    if (button) button.disabled = false;
    if (refreshCompare) refreshCompare.disabled = false;
  }
}

if (button) button.addEventListener('click', load);
if (refreshCompare) refreshCompare.addEventListener('click', load);
load();