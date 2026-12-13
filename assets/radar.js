(() => {
  const $ = id => document.getElementById(id);
  const root = $('opportunity-radar-list');
  const status = $('opportunity-radar-status');
  const discover = $('opportunity-radar-discover');
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const money = cents => (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const date = ms => ms ? new Date(Number(ms)).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';

  function showMessage(text, kind = 'info') {
    if (window.adminFeedback?.set) window.adminFeedback.set('opportunity-radar-status', text, kind);
    else status.textContent = text;
  }

  function render(items = [], latest = 0) {
    root.replaceChildren();
    $('opportunity-radar-last').textContent = latest ? 'Última pesquisa: ' + date(latest) : 'Nenhuma pesquisa registrada ainda.';
    if (!items.length) {
      const empty = el('div', 'empty-state');
      empty.append(el('strong', '', 'O Radar ainda não tem oportunidades'), el('p', '', 'Execute uma pesquisa para cruzar tendências reais do Mercado Livre com as categorias atuais da MECCARTPLACE.'));
      root.append(empty);
      return;
    }
    for (const item of items) {
      const card = el('article', 'card panel radar-card');
      if (item.image_url) {
        const image = el('img', 'radar-image');
        image.src = item.image_url;
        image.alt = 'Imagem de referência do anúncio: ' + item.title;
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        card.append(image);
      } else card.append(el('div', 'radar-image-empty', 'Sem imagem'));
      const body = el('div', 'radar-body');
      const head = el('div', 'radar-head');
      const title = el('h3', 'radar-title', item.title);
      head.append(title, el('span', 'badge bg-blue-lt radar-score', 'Aderência ' + (item.brand_fit_score ?? '—') + '/100'));
      body.append(head);
      body.append(el('p', 'text-secondary mt-2 mb-2 radar-category', item.category_path || 'Categoria não identificada'));
      body.append(el('p', 'mb-2 radar-fit-reason', item.fit_reason || 'Análise de coerência da marca pendente.'));
      const facts = el('div', 'radar-facts');
      facts.append(el('span', 'badge bg-azure-lt', item.trend_group + ' · posição #' + item.trend_position));
      facts.append(el('span', 'badge bg-purple-lt', 'Prioridade ' + (item.strategy_score ?? '—') + '/100'));
      facts.append(el('span', 'badge bg-green-lt', money(item.price_cents)));
      facts.append(el('span', 'badge bg-indigo-lt', 'Interesse da categoria ' + (item.category_interest_score ?? 0) + '/100'));
      if (item.sold_quantity !== null && item.sold_quantity !== undefined) facts.append(el('span', 'badge bg-secondary-lt', 'Vendas exibidas no anúncio: ' + item.sold_quantity));
      facts.append(el('span', 'badge bg-yellow-lt', 'Direito da imagem pendente'));
      facts.append(el('span', 'badge bg-secondary-lt', 'Visto em ' + date(item.last_seen)));
      body.append(facts);
      const actions = el('div', 'radar-actions');
      const choose = el('button', 'btn btn-primary', item.status === 'selected' ? 'Na lista de revisão' : 'Selecionar para revisão');
      choose.type = 'button'; choose.disabled = item.status === 'selected';
      choose.onclick = () => update(item.listing_id, 'selected');
      const open = el('a', 'btn btn-outline-secondary', 'Abrir anúncio');
      open.href = item.listing_url; open.target = '_blank'; open.rel = 'noopener noreferrer';
      actions.append(choose, open);
      const more = el('details', 'radar-more-actions');
      more.append(el('summary', '', 'Mais ações'));
      const extra = el('div', 'radar-extra-actions');
      const copy = el('button', 'btn btn-outline-secondary btn-sm', 'Copiar link');
      copy.type = 'button'; copy.onclick = async () => {
        try { await navigator.clipboard.writeText(item.listing_url); showMessage('Link do anúncio copiado.', 'success'); }
        catch { showMessage('Não foi possível copiar. Abra o anúncio e copie o endereço.', 'error'); }
      };
      const discard = el('button', 'btn btn-outline-danger btn-sm', 'Descartar');
      discard.type = 'button'; discard.onclick = () => update(item.listing_id, 'discarded');
      extra.append(copy, discard); more.append(extra);
      actions.append(more); body.append(actions); card.append(body); root.append(card);
    }
  }

  async function load() {
    try {
      const response = await fetch('/admin/radar-data', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Falha ao carregar o Radar.');
      render(data.items, data.latest);
    } catch (error) { showMessage(error.message, 'error'); }
  }

  async function post(payload) {
    const response = await fetch('/admin/radar-data', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || 'Não foi possível concluir a ação.');
    return data;
  }

  async function update(listing_id, nextStatus) {
    try {
      const data = await post({ action: 'update_status', listing_id, status: nextStatus });
      render(data.items);
      showMessage(nextStatus === 'selected' ? 'Anúncio guardado para revisão. Ainda não foi publicado.' : 'Anúncio descartado.', 'success');
    } catch (error) { showMessage(error.message, 'error'); }
  }

  discover.onclick = async () => {
    discover.disabled = true;
    showMessage('Consultando tendências e anúncios do Mercado Livre; a análise registra somente dados encontrados na fonte.', 'loading');
    try {
      const data = await post({ action: 'discover' });
      render(data.items, data.checkedAt);
      showMessage(data.aiReviewed
        ? data.analyzed + ' anúncios analisados; ' + data.recommendations + ' tiveram aderência à marca e foram destacados para revisão.'
        : data.analyzed + ' anúncios encontrados e guardados como dados brutos. A análise estratégica de IA ainda não foi concluída; confira a chave de IA do Preview e pesquise novamente.', data.aiReviewed ? 'success' : 'warning');
    } catch (error) { showMessage(error.message, 'error'); }
    finally { discover.disabled = false; }
  };
  $('opportunity-radar-refresh').onclick = load;
  load();
})();
