(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const personas = {
    researcher: {
      nick: 'Lívia',
      color: '#6366f1',
      svg: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="24" r="11" fill="currentColor" opacity=".2"/><circle cx="32" cy="24" r="9.5" stroke="currentColor" stroke-width="2.4"/><path d="M16 52c1.5-8.5 7.5-13 16-13s14.5 4.5 16 13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="46" cy="43" r="6" fill="var(--surface)" stroke="currentColor" stroke-width="2.2"/><path d="M50.5 47.5L55 52" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M27 23h3M34 23h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    },
    copywriter: {
      nick: 'Maya',
      color: '#ec4899',
      svg: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="24" r="11" fill="currentColor" opacity=".2"/><circle cx="32" cy="24" r="9.5" stroke="currentColor" stroke-width="2.4"/><path d="M16 52c1.5-8.5 7.5-13 16-13s14.5 4.5 16 13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M46 14l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2 2-4.5z" fill="currentColor"/><path d="M28 27c2 1.5 6 1.5 8 0" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    },
    publisher: {
      nick: 'Helena',
      color: '#10b981',
      svg: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="24" r="11" fill="currentColor" opacity=".2"/><circle cx="32" cy="24" r="9.5" stroke="currentColor" stroke-width="2.4"/><path d="M16 52c1.5-8.5 7.5-13 16-13s14.5 4.5 16 13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M44 45l4 4 8-9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    },
    analyst: {
      nick: 'Rafaela',
      color: '#f59e0b',
      svg: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="24" r="11" fill="currentColor" opacity=".2"/><circle cx="32" cy="24" r="9.5" stroke="currentColor" stroke-width="2.4"/><path d="M16 52c1.5-8.5 7.5-13 16-13s14.5 4.5 16 13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M42 49V43M47 49V39M52 49v-6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
    },
  };

  function avatarNode(cls, agentId) {
    const box = el('div', cls);
    const p = personas[agentId] || personas.researcher;
    box.style.setProperty('--agent-color', p.color);
    const parsed = new DOMParser().parseFromString(p.svg, 'image/svg+xml');
    box.append(document.importNode(parsed.documentElement, true));
    return box;
  }

  const intervals = [
    [60, 'A cada 1 hora'],
    [360, 'A cada 6 horas'],
    [720, 'A cada 12 horas'],
    [1440, 'Uma vez por dia'],
  ];

  const statusLabel = { ok: 'Concluído', warning: 'Atenção', blocked: 'Aguardando chave', error: 'Erro' };
  const names = { researcher: 'Lívia · Pesquisadora', copywriter: 'Maya · Redatora', publisher: 'Helena · Publicadora', analyst: 'Rafaela · Analista' };
  let busy = false;
  let activeFilter = 'all';
  let latestData = null;

  async function api(opts = {}) {
    const r = await fetch('/admin/team-data', { ...opts, cache: 'no-store' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.error || 'Erro ao comunicar com o Time de IA.');
    return data;
  }

  function renderLogs(logs) {
    const feed = $('team-logs');
    feed.replaceChildren();
    const filtered = activeFilter === 'all' ? logs : logs.filter((l) => l.agent_id === activeFilter);
    if (!filtered.length) {
      feed.append(el('p', 'hint', 'Nenhuma atividade registrada para este filtro ainda.'));
      return;
    }
    for (const log of filtered) {
      const p = personas[log.agent_id] || personas.researcher;
      const item = el('article', 'feed-item');
      item.style.setProperty('--agent-color', p.color);
      const body = el('div');
      const meta = el('div', 'feed-meta');
      const badge = el('span', 'feed-status', statusLabel[log.status] || log.status);
      badge.dataset.status = log.status;
      meta.append(
        el('strong', '', names[log.agent_id] || log.agent_id),
        badge,
        el('span', '', new Date(log.created_at).toLocaleString('pt-BR'))
      );
      body.append(meta, el('h3', 'feed-title', log.title));
      if (log.detail) body.append(el('p', 'feed-detail', log.detail));
      item.append(avatarNode('feed-avatar', log.agent_id), body);
      feed.append(item);
    }
  }

  function renderFilters(logs) {
    const bar = $('team-filters');
    bar.replaceChildren();
    const choices = [['all', 'Todas'], ['researcher', 'Lívia'], ['copywriter', 'Maya'], ['publisher', 'Helena'], ['analyst', 'Rafaela']];
    for (const [id, label] of choices) {
      const b = el('button', 'team-filter', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(activeFilter === id));
      b.onclick = () => {
        activeFilter = id;
        renderFilters(logs);
        renderLogs(logs);
      };
      bar.append(b);
    }
  }

  function render(data) {
    latestData = data;
    const pill = $('team-provider-pill');
    const statusText = $('team-provider-status');
    if (data.configured) {
      pill.dataset.state = 'ok';
      statusText.textContent = 'Gemini conectado · modo automático';
    } else {
      pill.dataset.state = 'error';
      statusText.textContent = 'Chave GEMINI_API_KEY pendente';
    }
    const enabledCount = data.agents.filter((a) => a.enabled).length;
    $('team-active-count').textContent = `${enabledCount}/${data.agents.length} ativas`;

    const cards = $('team-cards');
    cards.replaceChildren();
    for (const agent of data.agents) {
      const p = personas[agent.id] || personas.researcher;
      const card = el('section', 'agent-card');
      card.style.setProperty('--agent-color', p.color);

      const head = el('div', 'agent-head');
      const titleBox = el('div', 'agent-title');
      const h2 = el('h2', '', p.nick);
      h2.append(el('span', 'agent-persona', `· ${agent.name}`));
      titleBox.append(h2, el('span', 'agent-role', agent.role));
      const badge = el('span', agent.enabled ? 'agent-badge active' : 'agent-badge', agent.enabled ? 'Automático' : 'Pausado');
      head.append(avatarNode('agent-avatar', agent.id), titleBox, badge);

      const desc = el('p', 'agent-desc', agent.description);
      const last = el('div', 'agent-last');
      last.append(el('strong', '', 'Última entrega'), document.createTextNode(agent.last_summary || 'Aguardando primeira execução.'));

      const controls = el('div', 'agent-actions');
      const select = el('select', 'form-select');
      select.setAttribute('aria-label', `Frequência de ${p.nick}`);
      for (const [val, label] of intervals) {
        const opt = el('option', '', label);
        opt.value = String(val);
        select.append(opt);
      }
      select.value = String(agent.interval_minutes);

      const toggleBtn = el('button', 'btn btn-outline-secondary', agent.enabled ? 'Pausar' : 'Ativar');
      toggleBtn.type = 'button';
      toggleBtn.disabled = busy;
      toggleBtn.onclick = () => send({ action: 'toggle', id: agent.id, enabled: !agent.enabled, interval: Number(select.value) }, `${p.nick} atualizada.`);

      select.onchange = () => send({ action: 'toggle', id: agent.id, enabled: Boolean(agent.enabled), interval: Number(select.value) }, `Frequência de ${p.nick} atualizada.`);

      const runBtn = el('button', 'btn btn-primary', 'Executar agora');
      runBtn.type = 'button';
      runBtn.disabled = busy;
      runBtn.onclick = () => send({ action: 'run', id: agent.id }, `${p.nick} concluiu a tarefa.`);

      controls.append(select, toggleBtn, runBtn);
      card.append(head, desc, last, controls);
      cards.append(card);
    }

    renderFilters(data.logs);
    renderLogs(data.logs);
  }

  async function load() {
    $('team-message').textContent = 'Atualizando equipe…';
    try {
      const data = await api();
      render(data);
      $('team-message').textContent = '';
    } catch (e) {
      $('team-message').textContent = e.message;
    }
  }

  async function send(payload, okMsg) {
    if (busy) return;
    busy = true;
    $('team-run-all').disabled = true;
    if (latestData) render(latestData);
    $('team-message').textContent = 'Time trabalhando… aguarde alguns segundos.';
    try {
      const data = await api({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      busy = false;
      $('team-run-all').disabled = false;
      render(data);
      $('team-message').textContent = okMsg;
    } catch (e) {
      busy = false;
      $('team-run-all').disabled = false;
      if (latestData) render(latestData);
      $('team-message').textContent = e.message;
    }
  }

  $('team-refresh').onclick = load;
  $('team-run-all').onclick = () => send({ action: 'run', id: 'all' }, 'Todas as 4 especialistas finalizaram a rodada.');
  load();
})();
