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

  function renderStoreSignals(signals = {}) {
    const summary = $('opportunity-radar-store-summary');
    const list = $('opportunity-radar-store-list');
    summary.textContent = '';
    list.replaceChildren();
    if (!signals.status || signals.status === 'unavailable') {
      summary.textContent = 'Os dados próprios de cliques estão indisponíveis no momento.';
      return;
    }
    if (signals.status === 'empty_catalog') {
      summary.textContent = 'Cadastre produtos visíveis com categoria para acompanhar sinais internos.';
      return;
    }
    summary.append(
      el('span', 'badge bg-blue-lt', Number(signals.total_clicks || 0).toLocaleString('pt-BR') + ' cliques em 7 dias'),
      el('span', 'badge bg-secondary-lt', Number(signals.visible_products || 0).toLocaleString('pt-BR') + ' produtos visíveis'),
      el('span', 'badge bg-secondary-lt', Number(signals.categories_with_clicks || 0).toLocaleString('pt-BR') + ' categorias com cliques'),
    );
    if (!signals.total_clicks) {
      list.append(el('p', 'radar-store-empty', 'Ainda não há cliques em links de produtos visíveis nos últimos 7 dias.'));
      return;
    }
    for (const category of signals.categories || []) {
      const card = el('article', 'radar-signal-card');
      const heading = el('div', 'radar-signal-heading');
      heading.append(el('h4', '', category.category), el('span', 'badge bg-indigo-lt', Number(category.clicks || 0).toLocaleString('pt-BR') + ' cliques'));
      card.append(heading);
      card.append(el('p', '', Number(category.product_count || 0).toLocaleString('pt-BR') + ' produtos visíveis nesta categoria · ' + Number(category.share_percent || 0).toLocaleString('pt-BR') + '% dos cliques em produtos'));
      if (Number(category.leader_clicks || 0) > 0 && category.leader_name) card.append(el('p', 'radar-signal-leader', 'Mais acessado: ' + category.leader_name + ' (' + Number(category.leader_clicks || 0).toLocaleString('pt-BR') + ' cliques)'));
      list.append(card);
    }
  }

  async function load() {
    try {
      const response = await fetch('/admin/radar-data', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Falha ao carregar o Radar.');
      render(data.items, data.latest);
      renderStoreSignals(data.storeSignals);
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
      const repeat=Number(data.repeated)||0;
      const detail=repeat?' '+repeat+' anúncio(s) repetidos ou já conhecidos não voltaram como novidade.':'';
      showMessage((data.aiReviewed
        ? data.analyzed + ' anúncios consultados; ' + data.recommendations + ' oportunidades avaliadas com aderência à marca.'
        : data.saved + ' anúncio(s) registrados. A análise estratégica de IA não foi concluída.')+detail, data.aiReviewed ? 'success' : 'warning');
    } catch (error) { showMessage(error.message, 'error'); }
    finally { discover.disabled = false; }
  };
  $('opportunity-radar-refresh').onclick = load;
  load();
})();
