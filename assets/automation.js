(() => {
  const $ = id => document.getElementById(id), n = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const defs = {
    offers: { name: 'Ofertas verificadas', desc: 'Compara anúncios afiliados previamente aprovados. Exige integração Mercado Livre.', intervals: [15, 30, 45] },
    catalog: { name: 'Diagnóstico do catálogo', desc: 'Valida produtos, formatos de links e referências de imagens. Não testa disponibilidade externa.', intervals: [60, 360, 720, 1440] },
    backup: { name: 'Backup de conteúdo', desc: 'Cria cópia recuperável da versão publicada. Mantém as últimas 7 no D1.', intervals: [1440, 2880, 10080] },
    report: { name: 'Relatório executivo', desc: 'Registra prioridades e indicadores em um relatório interno. Mantém 14 cópias.', intervals: [1440, 10080] },
  };
  const status = { pending: 'Aguardando', running: 'Executando', ok: 'Concluída', error: 'Falha', warning: 'Atenção', blocked: 'Bloqueada' };
  const fmt = v => v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Sem registro';
  const intervalText = v => v < 60 ? v + ' minutos' : v < 1440 ? v / 60 + ' horas' : v / 1440 + ' dias';
  let busy = false, last = null;
  function button(text, fn) { const b = n('button', 'btn btn-outline-secondary', text); b.type = 'button'; b.onclick = fn; return b; }
  async function load(payload) {
    if (busy) return; busy = true;
    document.querySelectorAll('#job-cards button,#job-cards input,#job-cards select,#job-refresh').forEach(e => e.disabled = true);
    $('job-message').textContent = payload ? 'Aplicando operação…' : 'Atualizando…';
    try {
      const r = await fetch('/admin/jobs', payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), cache: 'no-store' } : { cache: 'no-store' });
      const d = await r.json(); if (!r.ok) throw Error(d.error || 'Falha');
      last = d; render(d);
      $('job-message').textContent = payload ? 'Operação processada. Consulte o resultado abaixo.' : '';
    } catch (e) { if (last) render(last); $('job-message').textContent = e.message; }
    finally { busy = false; $('job-refresh').disabled = false; }
  }
  function render(d) {
    const h = d.automationHealth;
    const sched = h?.lastScheduled;
    if (sched) {
      const delayTxt = sched.delayed ? ` · Atraso: ${sched.delayMinutes} min (frequência: ${sched.configuredMinutes} min)` : '';
      $('job-heartbeat').textContent = `Agendada (${sched.statusLabel}): ${sched.atFormatted}${delayTxt} · ${sched.detail}`;
      const manualEl = $('job-manual-note');
      if (manualEl) {
        manualEl.textContent = h.lastManual
          ? `Último disparo manual (separado do cron): ${h.lastManual.statusLabel} em ${h.lastManual.atFormatted}`
          : 'Nenhum disparo manual recente registrado.';
      }
    } else {
      const age = Date.now() - d.heartbeat;
      $('job-heartbeat').textContent = d.heartbeat && age >= 0 && age < 35 * 60000 ? 'Sinal recente do Worker · ' + fmt(d.heartbeat) : 'Execução programada ainda não confirmada' + (d.heartbeat ? ' · Último sinal: ' + fmt(d.heartbeat) : '');
    }

    const agentsBox = $('job-agents-health');
    if (agentsBox && Array.isArray(h?.agents)) {
      agentsBox.replaceChildren(...h.agents.map(a => {
        const box = n('div', 'card');
        box.style.padding = '10px';
        const srcTxt = a.lastSource === 'scheduled' ? 'Agendada' : a.lastSource === 'manual' ? 'Manual' : 'Sem execução';
        const delayTxt = a.delayed ? ` · Atraso (${a.delayMinutes}m vs ${a.intervalMinutes}m)` : '';
        box.append(
          n('strong', '', a.name),
          n('span', 'hint', `${a.statusLabel} · ${srcTxt}${delayTxt}`),
          n('small', 'hint', `Última: ${a.lastRunFormatted}`)
        );
        return box;
      }));
    }

    const cards = $('job-cards'); cards.replaceChildren();
    for (const r of d.rules) {
      const def = defs[r.job]; if (!def) continue;
      const card = n('section', 'card panel job-card'), head = n('div', 'job-head'); head.append(n('h2', '', def.name));
      const toggle = n('input'); toggle.type = 'checkbox'; toggle.checked = !!r.enabled; toggle.setAttribute('role', 'switch'); toggle.setAttribute('aria-label', 'Agendamento: ' + def.name);
      const switchLabel = n('label', 'job-switch'); switchLabel.append(toggle, n('span', '', r.enabled ? 'Agendada' : 'Pausada')); head.append(switchLabel);
      const select = n('select', 'form-select'); select.setAttribute('aria-label', 'Frequência de ' + def.name);
      for (const interval of def.intervals) { const o = n('option', '', intervalText(interval)); o.value = interval; select.append(o); }
      select.value = r.interval_minutes;
      const save = () => load({ action: 'save', job: r.job, enabled: toggle.checked, interval: Number(select.value) }); toggle.onchange = save; select.onchange = save;
      const running = r.lock_until > Date.now(); const state = running ? 'running' : r.status === 'running' ? 'error' : r.status;
      const info = n('p', 'job-state', status[state] || 'Desconhecida'); info.dataset.state = state;
      const run = button('Executar agora', () => load({ action: 'run', job: r.job })); run.disabled = running || (r.job === 'offers' && (!d.offersConfigured || !r.enabled));
      const freq = n('label', 'job-frequency', 'Frequência'); freq.append(select);
      card.append(head, n('p', 'hint', def.desc), freq, info, n('p', 'hint', r.detail || 'Nenhuma execução registrada.'), n('p', 'hint', 'Última conclusão: ' + fmt(r.last_finished)), run);
      if (r.job === 'offers' && !d.offersConfigured) card.append(n('p', 'hint', 'Credenciais ou anúncios aprovados ausentes no Pages. O Worker possui configuração separada.'));
      cards.append(card);
    }
    const history = $('job-history'); history.replaceChildren();
    for (const item of d.history) {
      const row = n('tr');
      for (const v of [defs[item.job]?.name || item.job, fmt(item.finished), item.source === 'scheduled' ? 'Programada' : 'Manual', (status[item.status] || item.status) + ' · ' + item.detail]) row.append(n('td', '', v));
      history.append(row);
    }
    if (!d.history.length) { const row = n('tr'), cell = n('td', '', 'Nenhuma execução registrada.'); cell.colSpan = 4; row.append(cell); history.append(row); }
    const backups = $('job-backups'); backups.replaceChildren();
    for (const b of d.backups) { const row = n('div', 'job-backup-row'); row.append(n('span', '', 'Versão ' + b.revision + ' · ' + fmt(b.created))); const a = n('a', 'btn btn-outline-secondary', 'Baixar JSON'); a.href = '/admin/job-backup?id=' + encodeURIComponent(b.id); a.download = ''; row.append(a); backups.append(row); }
    if (!d.backups.length) backups.append(n('p', 'hint', 'Nenhuma cópia programada criada.'));
  }
  $('job-refresh').onclick = () => load(); load();
})();
