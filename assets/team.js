(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const intervals = [
    [60, 'A cada 1 hora'],
    [360, 'A cada 6 horas'],
    [720, 'A cada 12 horas'],
    [1440, 'Uma vez por dia'],
  ];

  const statusLabel = { ok: 'Concluído', warning: 'Atenção', blocked: 'Aguardando chave', error: 'Erro' };
  const names = { researcher: 'Pesquisadora', copywriter: 'Redatora & Social', publisher: 'Publicadora', analyst: 'Analista' };
  let busy = false;

  async function api(opts = {}) {
    const r = await fetch('/admin/team-data', { ...opts, cache: 'no-store' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.error || 'Erro ao comunicar com o Time de IA.');
    return data;
  }

  function render(data) {
    const p = $('team-provider-status');
    if (data.configured) {
      p.textContent = 'Ativo · Gemini 2.5 Flash conectado.';
      p.style.color = 'var(--chart-clicks)';
    } else {
      p.textContent = 'Chave GEMINI_API_KEY ainda não configurada na Cloudflare (Pages e Worker).';
      p.style.color = 'var(--error)';
    }

    const cards = $('team-cards');
    cards.replaceChildren();
    for (const agent of data.agents) {
      const card = el('section', 'card panel');
      const head = el('div', 'panel-header');
      const titleBox = el('div');
      titleBox.append(el('h2', '', agent.name), el('small', '', agent.role));
      const badge = el('span', 'badge', agent.enabled ? 'Automático' : 'Pausado');
      head.append(titleBox, badge);

      const desc = el('p', 'hint', agent.description);
      const last = el('p', '', agent.last_summary ? `Última ação: ${agent.last_summary}` : 'Ainda não executou.');

      const controls = el('div', 'actions');
      const select = el('select', 'form-select');
      select.setAttribute('aria-label', `Frequência de ${agent.name}`);
      for (const [val, label] of intervals) {
        const opt = el('option', '', label);
        opt.value = String(val);
        select.append(opt);
      }
      select.value = String(agent.interval_minutes);

      const toggleBtn = el('button', 'btn btn-outline-secondary', agent.enabled ? 'Pausar' : 'Ativar');
      toggleBtn.type = 'button';
      toggleBtn.disabled = busy;
      toggleBtn.onclick = () => send({ action: 'toggle', id: agent.id, enabled: !agent.enabled, interval: Number(select.value) }, `${agent.name} atualizado.`);

      select.onchange = () => send({ action: 'toggle', id: agent.id, enabled: Boolean(agent.enabled), interval: Number(select.value) }, `Frequência de ${agent.name} atualizada.`);

      const runBtn = el('button', 'btn btn-primary', 'Executar agora');
      runBtn.type = 'button';
      runBtn.disabled = busy;
      runBtn.onclick = () => send({ action: 'run', id: agent.id }, `${agent.name} executou.`);

      controls.append(select, toggleBtn, runBtn);
      card.append(head, desc, last, controls);
      cards.append(card);
    }

    const tbody = $('team-logs');
    tbody.replaceChildren();
    if (!data.logs.length) {
      const tr = el('tr');
      const td = el('td', '', 'Nenhuma atividade registrada ainda.');
      td.colSpan = 4;
      tr.append(td);
      tbody.append(tr);
      return;
    }
    for (const log of data.logs) {
      const tr = el('tr');
      tr.append(
        el('td', '', names[log.agent_id] || log.agent_id),
        el('td', '', new Date(log.created_at).toLocaleString('pt-BR')),
        el('td', '', statusLabel[log.status] || log.status),
        el('td', '', `${log.title}${log.detail ? ' — ' + log.detail : ''}`)
      );
      tbody.append(tr);
    }
  }

  async function load() {
    $('team-message').textContent = 'Carregando time…';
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
    $('team-message').textContent = 'Executando…';
    try {
      const data = await api({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      render(data);
      $('team-message').textContent = okMsg;
    } catch (e) {
      $('team-message').textContent = e.message;
    } finally {
      busy = false;
      $('team-run-all').disabled = false;
    }
  }

  $('team-refresh').onclick = load;
  $('team-run-all').onclick = () => send({ action: 'run', id: 'all' }, 'Todo o Time de IA finalizou a rodada.');
  load();
})();
