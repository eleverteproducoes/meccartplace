(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const meta = {
    researcher: { nick: 'Lívia · Pesquisadora', area: 'Catálogo', color: '#6366f1', action: ['Abrir catálogo', '/admin/editor#catalogo'] },
    copywriter: { nick: 'Maya · Redatora', area: 'Marketing', color: '#ec4899', action: ['Ver campanhas', '/admin/marketing'] },
    publisher: { nick: 'Helena · Publicadora', area: 'SEO e Vitrine', color: '#10b981', action: ['Abrir editor', '/admin/editor#seo'] },
    analyst: { nick: 'Rafaela · Analista', area: 'Estratégia', color: '#f59e0b', action: ['Ver financeiro', '/admin/financeiro'] },
    producthunter: { nick: 'Caio · Product Hunter', area: 'Produtos', color: '#0ea5e9', action: ['Importar produtos', '/admin/editor#importar'] },
    priceintel: { nick: 'Lucas · Preços', area: 'Ofertas', color: '#8b5cf6', action: ['Monitor de ofertas', '/admin/ofertas'] },
    siteeditor: { nick: 'Sofia · Editora do Site', area: 'Vitrine', color: '#14b8a6', action: ['Editar vitrine', '/admin/editor#conteudo'] },
    partnerhunter: { nick: 'Gabriel · Parcerias', area: 'Parceiros', color: '#f97316', action: ['Conexões e redes', '/admin/conexoes'] },
  };
  const pieColors = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#0ea5e9', '#8b5cf6', '#14b8a6', '#f97316'];

  function buildPie(title, unit, slices) {
    const box = el('section', 'pie-box');
    box.append(el('h3', '', title));
    const wrap = el('div', 'pie-wrap');
    const center = el('div', 'pie-center');
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('pie-svg');

    const safe = slices.length ? slices : [{ label: 'Sem dados ainda', value: 1, empty: true }];
    const total = safe.reduce((s, x) => s + x.value, 0) || 1;
    const r = 34, c = 2 * Math.PI * r;
    let offset = 0;

    const legend = el('ul', 'pie-legend');
    safe.forEach((s, i) => {
      const color = s.empty ? 'var(--line)' : pieColors[i % pieColors.length];
      const frac = s.value / total;
      const len = frac * c;
      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', '50'); circle.setAttribute('cy', '50'); circle.setAttribute('r', String(r));
      circle.setAttribute('stroke', color);
      circle.setAttribute('stroke-dasharray', `${len} ${c}`);
      circle.setAttribute('stroke-dashoffset', String(-offset));
      circle.classList.add('pie-slice');
      svg.append(circle);
      offset += len;

      const li = el('li');
      const sw = el('span', 'pie-swatch'); sw.style.background = color;
      li.append(sw, el('span', '', s.label), el('strong', '', s.empty ? '0' : `${s.value} (${Math.round(frac * 100)}%)`));
      legend.append(li);
    });

    const centerText = el('div', 'pie-center-label');
    centerText.append(el('strong', '', String(safe.every((x) => x.empty) ? 0 : total)), el('small', '', unit));
    center.append(svg, centerText);
    wrap.append(center, legend);
    box.append(wrap);
    return box;
  }

  function render(data) {
    const charts = $('rec-charts');
    charts.replaceChildren();
    const ins = data.insights || {};

    const areaCounts = new Map();
    for (const l of data.logs || []) {
      const m = meta[l.agent_id];
      if (!m) continue;
      areaCounts.set(m.area, (areaCounts.get(m.area) || 0) + 1);
    }
    charts.append(
      buildPie('Recomendações por área', 'entregas', [...areaCounts.entries()].map(([label, value]) => ({ label, value }))),
      buildPie('Visibilidade e interesse da loja', 'eventos', [
        { label: 'Visualizações (7d)', value: ins.views || 0 },
        { label: 'Cliques em ofertas (7d)', value: ins.clicks || 0 },
      ].filter((x) => x.value > 0))
    );

    const cards = $('rec-cards');
    cards.replaceChildren();
    for (const agent of data.agents || []) {
      const m = meta[agent.id] || { nick: agent.name, area: agent.role, color: '#385bc9', action: ['Ver painel', '/admin/equipe'] };
      const lastLog = (data.logs || []).find((l) => l.agent_id === agent.id);
      const card = el('article', 'agent-card');
      card.style.setProperty('--agent-color', m.color);

      const head = el('div', 'agent-head');
      const av = el('div', 'agent-avatar');
      const img = el('img', 'agent-photo'); img.src = `/assets/team/${agent.id}.webp`; img.alt = m.nick;
      av.append(img);
      const tb = el('div', 'agent-title');
      tb.append(el('h2', '', m.nick), el('span', 'agent-role', m.area));
      head.append(av, tb);

      const box = el('div', 'agent-last');
      box.append(
        el('strong', '', lastLog ? lastLog.title : 'Aguardando recomendação'),
        document.createTextNode(lastLog?.detail || 'Clique em "Executar ecossistema agora" em Ecossistema de IA para gerar a primeira recomendação.')
      );

      const actions = el('div', 'agent-actions');
      const link = el('a', 'btn btn-primary', m.action[0]);
      link.href = m.action[1];
      actions.append(link);

      card.append(head, box, actions);
      cards.append(card);
    }

    const digest = (data.messages || []).find((m) => m.topic === 'Resumo Diário');
    const wa = $('rec-whatsapp');
    if (wa) {
      const msgText = digest?.message || `Resumo MECCARTPLACE: ${ins.views || 0} visualizações e ${ins.clicks || 0} cliques nos últimos 7 dias.`;
      wa.href = `https://wa.me/?text=${encodeURIComponent(msgText)}`;
    }
  }

  async function importLink(e) {
    e.preventDefault();
    const url = $('quick-import-url')?.value?.trim();
    const category = $('quick-import-cat')?.value?.trim() || '';
    const imageRightsConfirmed = $('quick-import-rights')?.checked === true;
    if (!url) return;
    if (!imageRightsConfirmed) {
      window.adminFeedback.set('rec-status', 'Confirme a autorização ou licença da imagem antes de importar.', 'warning');
      return;
    }
    const btn = $('quick-import-btn');
    btn.disabled = true;
    window.adminFeedback.set('rec-status', 'Consultando os dados do anúncio e enviando ao Conselho…', 'loading');
    try {
      const res = await fetch('/admin/team-data?scope=summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import_link', url, category, imageRightsConfirmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Error(data.error || 'Falha ao importar link.');
      $('quick-import-url').value = '';
      $('quick-import-cat').value = '';
      $('quick-import-rights').checked = false;
      render(data);
      window.adminFeedback.set('rec-status', data.importResult?.applied
        ? 'Produto importado, aprovado pelo Conselho e publicado na vitrine!'
        : `Importação registrada: ${data.importResult?.detail || 'aguardando consenso.'}`, 'info');
    } catch (err) {
      window.adminFeedback.set('rec-status', err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function load() {
    window.adminFeedback.set('rec-status', 'Buscando recomendações…', 'loading');
    const clearSkeleton = window.adminFeedback.skeleton('rec-charts');
    try {
      const r = await fetch('/admin/team-data?scope=summary', { cache: 'no-store' });
      const data = await r.json();
      render(data);
      window.adminFeedback.set('rec-status', '');
    } catch (e) {
      window.adminFeedback.set('rec-status', e.message);
    } finally {
      clearSkeleton();
    }
  }

  if ($('quick-import-form')) $('quick-import-form').onsubmit = importLink;
  $('rec-refresh').onclick = load;
  load();
})();
