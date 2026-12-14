(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const personas = {
    ceo: {nick:'CEO',color:'#8a671f'},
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
    producthunter: {
      nick: 'Caio',
      color: '#0ea5e9',
      svg: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="24" r="11" fill="currentColor" opacity=".2"/><circle cx="32" cy="24" r="9.5" stroke="currentColor" stroke-width="2.4"/><path d="M16 52c1.5-8.5 7.5-13 16-13s14.5 4.5 16 13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="48" cy="44" r="7" fill="var(--surface)" stroke="currentColor" stroke-width="2.2"/><circle cx="48" cy="44" r="2.5" fill="currentColor"/></svg>',
    },
    siteeditor: {
      nick: 'Sofia',
      color: '#14b8a6',
    },
    partnerhunter: {
      nick: 'Gabriel',
      color: '#f97316',
    },
    priceintel: {
      nick: 'Lucas',
      color: '#8b5cf6',
      svg: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="24" r="11" fill="currentColor" opacity=".2"/><circle cx="32" cy="24" r="9.5" stroke="currentColor" stroke-width="2.4"/><path d="M16 52c1.5-8.5 7.5-13 16-13s14.5 4.5 16 13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M43 42l5-5 7 7-5 5-7-7z" fill="var(--surface)" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    },
  };

  const pieColors = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#38bdf8', '#a855f7'];

  function avatarNode(cls, agentId, tag = 'div') {
    const box = el(tag, cls);
    const p = personas[agentId] || personas.researcher;
    box.style.setProperty('--agent-color', p.color);
    if(agentId==='ceo'){
      box.append(el('strong','','CEO'));
      return box;
    }
    const img = el('img', 'agent-photo');
    img.src = `/assets/team/${agentId}.webp`;
    img.alt = p.nick;
    img.loading = 'lazy';
    box.append(img);
    return box;
  }

  const intervals = [
    [1, 'Ao vivo (1 min)'],
    [5, 'A cada 5 min'],
    [15, 'A cada 15 min'],
    [30, 'A cada 30 min'],
    [60, 'A cada 1 hora'],
    [180, 'A cada 3 horas'],
    [360, 'A cada 6 horas'],
    [720, 'A cada 12 horas'],
    [1440, 'Uma vez por dia'],
    [10080, 'Uma vez por semana'],
  ];

  const statusLabel = { ok: 'Concluído', warning: 'Atenção', blocked: 'Bloqueado', error: 'Erro' };
  const roleTools = {
    researcher: { task: 'request_photos', btn: 'Pedir fotos ao Caio', links: [['Abrir Catálogo', '/admin/editor#catalogo']] },
    producthunter: { task: 'research_gallery', btn: 'Pesquisar fotos adicionais', extra: {task:'download_missing_photos',btn:'Baixar fotos principais pendentes'}, links: [['Importar por link', '/admin/recomendacoes#importar-link']] },
    ceo: {task:'review_council',btn:'Deliberar e revisar decisões',links:[['Cadeira no Conselho','/admin/sala#presidencia'],['Caderno de Experimentos','/admin/marketing#experimentos']]},
    priceintel: { task: 'audit_all_links', btn: 'Auditar todos os links', links: [['Monitor de Ofertas', '/admin/ofertas']] },
    siteeditor: { task: 'convene_council', btn: 'Convocar Conselho agora', links: [['Editor do Site', '/admin/editor#conteudo']] },
    copywriter: { task: 'distribute_latest', btn: 'Preparar oferta conferida', extra: { task: 'reply_comments', btn: 'Preparar respostas do Instagram' }, links: [['Rascunhos de marketing', '/admin/marketing#oferta-instagram'], ['Comentários do Instagram', '/admin/conexoes#instagram'], ['Pedir Story e Reel', '/admin/marketing#campanhas']] },
    publisher: { task: 'optimize_seo', btn: 'Conferir SEO da revisão', links: [['SEO da Vitrine', '/admin/editor#seo']] },
    analyst: { task: 'supervise_team', btn: 'Supervisionar prazos (SLA)', extra: { task: 'daily_digest', btn: 'Gerar resumo diário' }, links: [['Financeiro', '/admin/financeiro'], ['Sala do Conselho', '/admin/sala']] },
    partnerhunter: { task: 'find_partners', btn: 'Mapear novos afiliados', links: [['Redes e Mídias', '/admin/conexoes']] },
  };
  const names = { ceo:'CEO · Revisão executiva', researcher: 'Lívia · Pesquisadora', copywriter: 'Maya · Marca e Redes', publisher: 'Helena · Revisora', analyst: 'Rafaela · Analista', producthunter: 'Caio · Product Hunter', priceintel: 'Lucas · Price Intelligence', siteeditor: 'Sofia · Editora do Site', partnerhunter: 'Gabriel · Caçador de Parcerias' };
  let busy = false;
  let workingId = null;
  let activeFilter = 'all';
  const selectedEntries = new Map();
  const clock = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
  const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  let selectedAgent = 'researcher';
  let selectedView = 'performance';
  let latestData = null;
  let linkedAgent = new URLSearchParams(location.search).get('agent');

  async function api(opts = {}) {
    const r = await fetch('/admin/team-data?scope=summary', { ...opts, cache: 'no-store' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.error || 'Erro ao comunicar com o Ecossistema de IA.');
    return data;
  }

  function logSlices(logs, id) {
    const myLogs = logs.filter((l) => l.agent_id === id);
    const ok = myLogs.filter((l) => l.status === 'ok').length;
    const warn = myLogs.filter((l) => l.status === 'warning').length;
    const err = myLogs.filter((l) => l.status === 'error' || l.status === 'blocked').length;
    return [
      { label: 'Concluídas', value: ok },
      { label: 'Atenção', value: warn },
      { label: 'Erros/Bloqueios', value: err },
    ].filter((s) => s.value > 0);
  }

  function chartForAgent(data, agentId) {
    const ins = data.insights || {};
    if ((agentId === 'researcher' || agentId === 'producthunter' || agentId === 'partnerhunter') && ins.categories?.length) {
      return { title: 'Produtos visíveis por categoria', unit: 'itens', slices: ins.categories };
    }
    if (agentId === 'siteeditor' && ins.visibility?.length) {
      return { title: `Produtos na vitrine (${ins.versions || 0} versões)`, unit: 'itens', slices: ins.visibility };
    }
    if (agentId === 'copywriter' && ins.campaigns?.length) {
      return { title: 'Campanhas de marketing por status', unit: 'camp.', slices: ins.campaigns };
    }
    if ((agentId === 'analyst' || agentId === 'priceintel') && (ins.views || ins.clicks)) {
      return {
        title: 'Engajamento nos últimos 7 dias',
        unit: 'eventos',
        slices: [
          { label: 'Visualizações', value: ins.views },
          { label: 'Cliques em ofertas', value: ins.clicks },
        ].filter((s) => s.value > 0),
      };
    }
    const fallback = logSlices(data.logs || [], agentId);
    return {
      title: agentId === 'publisher' ? `Entregas e versões (${ins.versions || 0} publicadas)` : 'Histórico de execuções',
      unit: 'ações',
      slices: fallback.length ? fallback : [{ label: 'Sem registros', value: 1, empty: true }],
    };
  }

  function buildPieChart(chart) {
    const box = el('div', 'pie-box');
    box.append(el('h3', '', chart.title));
    const wrap = el('div', 'pie-wrap');
    const center = el('div', 'pie-center');

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('pie-svg');

    const total = chart.slices.reduce((sum, s) => sum + s.value, 0) || 1;
    const radius = 34;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    const legend = el('ul', 'pie-legend');
    chart.slices.forEach((slice, i) => {
      const color = slice.empty ? 'var(--line)' : pieColors[i % pieColors.length];
      const frac = slice.value / total;
      const len = frac * circumference;

      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', '50');
      circle.setAttribute('cy', '50');
      circle.setAttribute('r', String(radius));
      circle.setAttribute('stroke', color);
      circle.setAttribute('stroke-dasharray', `${len} ${circumference}`);
      circle.setAttribute('stroke-dashoffset', String(-offset));
      circle.classList.add('pie-slice');
      const title = document.createElementNS(ns, 'title');
      title.textContent = `${slice.label}: ${slice.empty ? 0 : slice.value} (${Math.round(frac * 100)}%)`;
      circle.append(title);
      svg.append(circle);

      offset += len;

      const li = el('li');
      const sw = el('span', 'pie-swatch');
      sw.style.background = color;
      const pct = slice.empty ? '0%' : `${Math.round(frac * 100)}%`;
      li.append(sw, el('span', '', slice.label), el('strong', '', slice.empty ? '0' : `${slice.value} (${pct})`));
      legend.append(li);
    });

    const centerText = el('div', 'pie-center-label');
    const realTotal = chart.slices.every((s) => s.empty) ? 0 : total;
    centerText.append(el('strong', '', String(realTotal)), el('small', '', chart.unit));
    center.append(svg, centerText);
    wrap.append(center, legend);
    box.append(wrap);
    return box;
  }

  function fmtMs(ms) {
    if (!ms || ms <= 0) return '—';
    return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
  }

  function buildResponseChart(agent, logs) {
    const mine = (logs || []).filter(log => log.agent_id === agent.id && Number(log.duration_ms) > 0).slice(0, 8).reverse();
    const box = el('div', 'perf-chart');
    const head = el('div', 'perf-chart-head');
    head.append(el('span', '', 'Tempo de resposta (ms)'), el('strong', '', mine.length ? `${mine.length} exec.` : 'Sem dados'));
    box.append(head);

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 240 64');
    svg.classList.add('perf-svg');

    if (!mine.length) {
      const txt = document.createElementNS(ns, 'text');
      txt.setAttribute('x', '120');
      txt.setAttribute('y', '36');
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', 'currentColor');
      txt.setAttribute('opacity', '0.45');
      txt.setAttribute('font-size', '11');
      txt.textContent = 'Aguardando medições';
      svg.append(txt);
    } else {
      const values = mine.map((l) => Number(l.duration_ms));
      const maxVal = Math.max(...values);
      const barW = 20;
      const gap = (240 - values.length * barW) / (values.length + 1);
      values.forEach((v, idx) => {
        const log = mine[idx];
        const h = Math.max(1, Math.round((v / maxVal) * 48));
        const x = gap + idx * (barW + gap);
        const y = 56 - h;
        const rect = document.createElementNS(ns, 'rect');
        rect.setAttribute('x', String(x));
        rect.setAttribute('y', String(y));
        rect.setAttribute('width', String(barW));
        rect.setAttribute('height', String(h));
        rect.setAttribute('rx', '4');
        rect.setAttribute('fill', log.status === 'ok' ? 'var(--agent-color, var(--accent))' : '#ef4444');
        rect.setAttribute('opacity', '0.88');
        const t = document.createElementNS(ns, 'title');
        t.textContent = `${log.title}: ${fmtMs(Number(log.duration_ms) || 0)}`;
        rect.append(t);
        svg.append(rect);
      });
    }
    box.append(svg);
    return box;
  }

  function productivity(data, id) {
    const base = data.activity;
    const days = base.byAgent[id]?.days || base.days.map(date => ({ date, ok: 0, warning: 0, failed: 0, other: 0 }));
    const series = [['ok','Concluídas'], ['warning','Com alerta'], ['failed','Falhas ou bloqueios'], ['other','Outros registros']];
    const sum = day => series.reduce((total,[key]) => total + day[key], 0);
    const total = days.reduce((count,day) => count + sum(day), 0);
    const max = Math.max(1, ...days.map(sum));
    const panel = el('section','agent-productivity');
    panel.append(el('h3','','Produtividade · últimos 7 dias'),
      el('p','hint',total ? total + ' registros de execução no período' : 'Nenhuma execução registrada no período.'));

    const outcomes=base.byAgent[id]?.decisions;
    if(outcomes){
      panel.append(el('p','hint',`Propostas criadas nos últimos 7 dias: ${outcomes.delivered} liberadas ou aplicadas, ${outcomes.waiting} em análise e ${outcomes.rejected} recusadas.`));
    }
    if (total) {
      const chart = el('div','productivity-chart');
      chart.setAttribute('role','group');
      chart.setAttribute('aria-label','Execuções diárias por resultado, em horário de São Paulo');
      const detail = el('p','productivity-day');
      detail.setAttribute('role','status');
      const describe = day => day.date.slice(5).split('-').reverse().join('/')+': '+
        series.map(([key,label]) => day[key]+' '+label.toLowerCase()).join(' · ');
      const buttons = [];
      function select(button, day) {
        for(const item of buttons)item.setAttribute('aria-pressed',String(item===button));
        detail.textContent=describe(day);
      }
      for(const day of days){
        const label=day.date.slice(5).split('-').reverse().join('/');
        const button=el('button','productivity-column');
        button.type='button';
        button.setAttribute('aria-label',describe(day));
        const track=el('span','productivity-track');
        track.setAttribute('aria-hidden','true');
        for(const [key] of series){
          if(!day[key])continue;
          const segment=el('span','productivity-segment');
          segment.dataset.result=key;
          segment.style.height=(day[key]/max*100)+'%';
          track.append(segment);
        }
        button.append(el('strong','',String(sum(day))),track,el('small','',label));
        button.onclick=()=>select(button,day);
        buttons.push(button);
        chart.append(button);
      }
      const legend=el('ul','productivity-legend');
      for(const [key,label] of series){
        const item=el('li','',label);
        item.dataset.result=key;
        legend.append(item);
      }
      panel.append(chart,legend,detail);
      select(buttons.at(-1),days.at(-1));
    }
    panel.append(el('p','hint','Histórico disponível em horário de São Paulo. Registros descartados antes desta atualização não podem ser recuperados pelo gráfico.'));
    return panel;
  }

  function renderInspector(data) {
    const box = $('agent-inspector');
    const agent = data.agents.find((a) => a.id === selectedAgent);
    $('team-detail-empty').hidden = Boolean(agent);
    box.hidden = !agent;
    if (!agent) return;
    const p = personas[agent.id] || personas.researcher;
    box.style.setProperty('--agent-color', p.color);
    box.replaceChildren();

    const head = el('div', 'inspector-head');
    const profile = el('div', 'inspector-profile');
    const titleBox = el('div');
    const lastTime = agent.last_run ? new Date(agent.last_run).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}) : 'Ainda não executou';
    titleBox.append(
      el('h3', '', `${p.nick} · ${agent.name}`),
      el('p', '', `${agent.role} · Última execução: ${lastTime}`)
    );
    profile.append(avatarNode('agent-avatar', agent.id), titleBox);

    const actions = el('div', 'actions');
    const runBtn = el('button', 'btn btn-primary', `Executar ${p.nick} agora`);
    runBtn.type = 'button';
    runBtn.disabled = busy;
    runBtn.onclick = () => send({ action: 'run', id: agent.id }, `${p.nick} concluiu a tarefa.`);
    const closeBtn = el('button', 'btn btn-outline-secondary', 'Fechar');
    closeBtn.type = 'button';
    closeBtn.onclick = () => {
      selectedAgent = null;
      renderCards(data);
      renderInspector(data);
      document.querySelector('#team-cards [data-agent="' + agent.id + '"]')?.focus();
      if (!document.activeElement?.matches('#team-cards button')) $('team-search').focus();
    };
    actions.append(runBtn);
    if($('admin-content').hasAttribute('data-role-radars')){
      const radar=el('a','btn btn-outline-primary','Abrir radar da função');
      radar.href='/admin/radares-agentes?agente='+encodeURIComponent(agent.id);
      const base=el('a','btn btn-outline-primary','Abrir base de conhecimento');
      base.href='/admin/bases-agentes?agente='+encodeURIComponent(agent.id);
      actions.append(radar,base);
    }
    actions.append(closeBtn);
    head.append(profile, actions);

    const rt = roleTools[agent.id];
    const roleBar = el('div', 'role-toolbar');
    if (rt) {
      const taskBtn = el('button', 'btn btn-outline-primary', rt.btn);
      taskBtn.type = 'button';
      taskBtn.disabled = busy;
      taskBtn.onclick = () => send({ action: 'agent_task', id: agent.id, task: rt.task }, `${p.nick} executou: ${rt.btn}.`);
      roleBar.append(taskBtn);
      if (rt.extra) {
        const extraBtn = el('button', 'btn btn-outline-primary', rt.extra.btn);
        extraBtn.type = 'button';
        extraBtn.disabled = busy;
        extraBtn.onclick = () => send({ action: 'agent_task', id: agent.id, task: rt.extra.task }, `${p.nick} executou: ${rt.extra.btn}.`);
        roleBar.append(extraBtn);
      }
      for (const [label, href] of rt.links) {
        const a = el('a', 'btn btn-outline-secondary', label);
        a.href = href;
        roleBar.append(a);
      }
    }

    const context = chartForAgent(data, agent.id);
    const recent = data.activity.byAgent[agent.id]?.logs || [];
    const facts = el('dl','agent-facts');
    for(const [label,value] of [
      ['Responsabilidade',agent.description],
      ['Situação',agent.enabled ? statusLabel[agent.status] || 'Ativo · sem execução registrada' : 'Pausado'],
      ['Rotina',agent.trigger==='event' ? 'Por evento' : intervals.find(([minutes])=>minutes===agent.interval_minutes)?.[1] || agent.interval_minutes+' min'],
      ['Último resultado',agent.last_summary || 'Sem registro'],
    ]){
      const row=el('div');
      row.append(el('dt','',label),el('dd','',value));
      facts.append(row);
    }

    const logsBox = el('div', 'inspector-logs');
    logsBox.append(el('h3', '', `Últimas entregas de ${p.nick}`));
    const myLogs = recent.slice(0,4);
    if (!myLogs.length) {
      logsBox.append(el('p', 'hint', `${p.nick} ainda não registrou entregas.`));
    } else {
      for (const log of myLogs) {
        const item = el('article', 'feed-item');
        item.style.setProperty('--agent-color', p.color);
        const body = el('div');
        const meta = el('div', 'feed-meta');
        const badge = el('span', 'feed-status', statusLabel[log.status] || log.status);
        badge.dataset.status = log.status;
        meta.append(badge, el('span', '', new Date(log.created_at).toLocaleString('pt-BR')));
        body.append(meta, el('h3', 'feed-title', log.title));
        if (log.detail) body.append(el('p', 'feed-detail', log.detail));
        item.append(avatarNode('feed-avatar', log.agent_id), body);
        logsBox.append(item);
      }
    }

    const chartsCol = el('div', 'inspector-secondary-charts');
    if(context.unit!=='ações')chartsCol.append(buildPieChart(context));
    chartsCol.append(buildResponseChart(agent,recent));
    const proposals=(data.proposals||[]).filter(item=>item.author_id===agent.id||Object.hasOwn(item.votes||{},agent.id)).slice(0,4);
    if(proposals.length){
      logsBox.append(el('h3','','Propostas recentes com participação do agente'));
      const list=el('ul','agent-related');
      for(const item of proposals)list.append(el('li','',item.title));
      const review=el('a','btn btn-outline-secondary','Abrir fila de revisão');
      review.href='/admin/revisoes#propostas';
      logsBox.append(list,review);
    }
    const performance = el('div', 'inspector-metrics');
    performance.append(productivity(data, agent.id), chartsCol);
    const routine = el('div');
    routine.append(facts);
    if (rt) routine.append(roleBar);
    routine.append(agentControls(agent, p.nick));
    box.append(head);
    appendInspectorTabs(box, [
      ['performance', 'Produtividade', performance],
      ['history', 'Histórico', logsBox],
      ['routine', 'Rotina e ferramentas', routine],
    ]);
  }

  function renderTeamFeed(id, entries, summary, detail, emptyMessage) {
    const list = $(id);
    const panel = $(id + '-detail');
    const offset = { top: list.scrollTop, left: list.scrollLeft };
    list.replaceChildren();
    panel.hidden = !entries.length;
    if (!entries.length) {
      panel.replaceChildren();
      list.append(el('p', 'hint', emptyMessage));
      return;
    }

    const buttons = [];
    function select(entry) {
      selectedEntries.set(id, entry.id);
      for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === entry.id));
      panel.replaceChildren(detail(entry));
      panel.scrollTop = 0;
    }
    for (const entry of entries) {
      const [title, subtitle] = summary(entry);
      const button = el('button', 'team-entry');
      button.type = 'button';
      button.setAttribute('aria-controls', panel.id);
      button.append(el('strong', '', title), el('span', '', subtitle));
      button.onclick = () => {
        select(entry);
        if (panel.getBoundingClientRect().top > innerHeight - 100) {
          panel.focus({ preventScroll: true });
          panel.scrollIntoView({ block: 'nearest' });
        }
      };
      list.append(button);
      buttons.push([entry.id, button]);
    }
    const previous = selectedEntries.get(id);
    const scroll = panel.scrollTop;
    const entry = entries.find(item => item.id === previous) || entries[0];
    select(entry);
    if (entry.id === previous) panel.scrollTop = scroll;
    list.scrollTop = offset.top;
    list.scrollLeft = offset.left;
  }

  const proposalLabels = {
    voting: 'Em votação', executive_review: 'Aguardando CEO', vetoed: 'Vetada pelo CEO',
    approved: 'Aprovada pelo Conselho', awaiting_review: 'Aguardando responsável', reviewed: 'Liberada pela administração',
    applied: 'Aplicada', rejected: 'Recusada', unchanged: 'Imagem já em uso',
  };
  const proposalKinds = {
    update_image: ['Edição de foto', 'Conselho Unânime (5/5)'],
    add_gallery_images: ['Fotos adicionais do produto', 'Conselho Unânime (5/5)'],
    create_product: ['Novo produto', 'Maioria (3/5)'],
    council_decision: ['Decisão estratégica', 'Registro do Conselho'],
  };

  function proposalState(prop) {
    if (prop.kind === 'council_decision' && prop.status === 'rejected' &&
      prop.detail === 'Proposta aprovada no consenso, mas bloqueada na validação final de mídia/link.') return 'registered';
    return prop.status;
  }

  function renderProposals(proposals) {
    const filter = $('team-proposal-state');
    const value = filter.value;
    const labels = { ...proposalLabels, registered: 'Decisão registrada' };
    const statuses = [...new Set(proposals.map(proposalState))];
    filter.replaceChildren(new Option('Todas as situações', ''), ...statuses.map(status => new Option(labels[status] || status, status)));
    filter.value = statuses.includes(value) ? value : '';
    const visible = proposals.filter(prop => !filter.value || proposalState(prop) === filter.value);
    renderTeamFeed('team-proposals', visible, prop => [
      prop.title,
      [labels[proposalState(prop)] || prop.status, clock.format(prop.created_at)].join(' · '),
    ], proposalDetail, 'Nenhuma proposta nessa situação.');
  }

  function proposalDetail(prop) {
    const body = el('article', 'team-entry-body');
    const [kind, rule] = proposalKinds[prop.kind] || ['Proposta', 'Conselho'];
    const state = proposalState(prop);
    const badge = el('span', 'feed-status', state === 'registered' ? 'Decisão registrada' : proposalLabels[state] || state);
    badge.dataset.status = { voting: 'warning', executive_review: 'warning', vetoed: 'error', rejected: 'error', applied: 'ok', approved: 'ok', registered: 'ok' }[state] || '';
    const meta = el('div', 'feed-meta');
    meta.append(el('strong', '', kind), el('span', 'council-badge', rule), badge, el('time', '', clock.format(prop.created_at)));
    body.append(el('h3', 'feed-title', prop.title), meta);
    if (prop.detail) body.append(el('p', 'feed-detail', state === 'registered' ? 'Os votos foram preservados como registro estratégico.' : prop.detail));
    if (prop.memory) {
      const memory=prop.memory;
      const rate=(clicks,views)=>views?(100*clicks/views).toLocaleString('pt-BR',{maximumFractionDigits:1}):'—';
      const messages={
        comparable:'Compare os períodos como um sinal observado, sem atribuir a diferença à decisão.',
        low_traffic:'Amostra insuficiente: é preciso ter ao menos 30 visualizações da vitrine em cada período.',
        overlap:'Houve outras publicações no período. Os resultados podem refletir mais de uma alteração.',
        new_product:'Produto novo. A primeira janela após a publicação serve de referência.',
      };
      body.append(el('strong','','Memória da decisão · Versão '+memory.revision));
      if (!memory.product_id) {
        body.append(el('p','hint','Alteração sem produto específico.'));
      } else if (!memory.measured_at) {
        body.append(el('p','hint','O resultado será coletado depois de 24 horas completas. Se esse período já passou, aguarde o próximo ciclo do CEO.'));
      } else {
        const after='Depois: '+memory.after_clicks+' cliques em '+memory.after_views+' visualizações ('+rate(memory.after_clicks,memory.after_views)+' por 100).';
        const before='Antes: '+memory.before_clicks+' cliques em '+memory.before_views+' visualizações ('+rate(memory.before_clicks,memory.before_views)+' por 100). ';
        body.append(el('p','feed-detail',(memory.status==='new_product'?'':before)+after),el('p','hint',messages[memory.status]||'Resultado registrado.'));
      }
    }
    if(prop.executive_outcome){
      const labels={support:'CEO apoiou',veto:'CEO vetou',council_rejected:'Sem quórum'};
      body.append(el('strong','',labels[prop.executive_outcome]),el('p','feed-detail',prop.executive_rationale),
        el('p','feed-detail','Lição registrada: '+prop.executive_lesson));
    }
    if (prop.ceo_summary) {
      body.append(el('strong','',prop.ceo_verdict==='attention'?'Parecer do CEO · Atenção':'Parecer do CEO · Alinhado'));
      body.append(el('p','feed-detail',prop.ceo_summary),el('p','feed-detail',prop.ceo_recommendation));
    } else if (['applied','rejected','vetoed','unchanged'].includes(prop.status)||(prop.kind==='council_decision'&&prop.status==='approved')) {
      body.append(el('p','hint','Aguardando parecer do CEO.'));
    }
    const votes = Object.entries(prop.votes || {});
    if (votes.length) {
      const tally = votes.filter(([, vote]) => vote.approve).length;
      const disclosure = el('details', 'team-entry-votes');
      disclosure.append(el('summary', '', `Votos do Conselho · ${tally} a favor, ${votes.length - tally} contra`));
      const argumentsList = el('ul');
      for (const [id, vote] of votes) {
        argumentsList.append(el('li', '', `${personas[id]?.nick || id} · ${vote.approve ? 'A favor' : 'Contra'} · ${vote.reason || 'Sem justificativa registrada'}`));
      }
      disclosure.append(argumentsList);
      body.append(disclosure);
    }
    if (['awaiting_review', 'reviewed', 'approved'].includes(state) && prop.kind !== 'council_decision') {
      const link = el('a', 'btn btn-outline-secondary', 'Abrir revisão da proposta');
      link.href = '/admin/revisoes?id=' + encodeURIComponent(prop.id) + '#propostas';
      body.append(link);
    }
    return body;
  }

  const participant = id => personas[id]?.nick || { council: 'Conselho', owner: 'Administração' }[id] || id;

  function renderConversations(messages, proposals) {
    const term = normalize($('team-conversation-search').value.trim());
    const titles = new Map(proposals.map(prop => [prop.id, prop.title]));
    const groups = new Map();
    for (const message of messages) {
      const topic = message.topic || 'Sem assunto';
      const id = message.proposal_id ? 'proposal:' + message.proposal_id :
        JSON.stringify([topic, ...[message.from_agent, message.to_agent].sort()]);
      if (!groups.has(id)) groups.set(id, {
        id, title: titles.get(message.proposal_id) || topic, updated: message.created_at, messages: [], participants: new Set(),
      });
      const group = groups.get(id);
      group.messages.push(message);
      group.participants.add(participant(message.from_agent));
      group.participants.add(participant(message.to_agent));
    }
    const entries = [...groups.values()].filter(group =>
      normalize([group.title, ...group.participants, ...group.messages.map(message => message.topic)].join(' ')).includes(term));
    renderTeamFeed('team-conversations', entries, group => [
      group.title,
      `${group.messages.length} ${group.messages.length === 1 ? 'mensagem' : 'mensagens'} · ${clock.format(group.updated)}`,
    ], conversationDetail, 'Nenhuma conversa encontrada.');
  }

  function conversationDetail(group) {
    const body = el('article', 'team-entry-body');
    body.append(el('h3', 'feed-title', group.title), el('p', 'hint', [...group.participants].join(' · ')));
    for (const message of [...group.messages].sort((a, b) => a.created_at - b.created_at)) {
      const bubble = el('div', 'team-conversation-message');
      const meta = el('div', 'feed-meta');
      meta.append(el('strong', '', `${participant(message.from_agent)} → ${participant(message.to_agent)}`),
        el('time', '', clock.format(message.created_at)));
      bubble.append(meta);
      if (message.topic && message.topic !== group.title) bubble.append(el('p', 'hint', message.topic));
      bubble.append(el('p', 'feed-detail', message.message));
      body.append(bubble);
    }
    return body;
  }

  function renderLogs(logs) {
    const visible = activeFilter === 'all' ? logs : logs.filter(log => log.agent_id === activeFilter);
    renderTeamFeed('team-logs', visible, log => [
      log.title,
      [participant(log.agent_id), statusLabel[log.status] || log.status, clock.format(log.created_at)].join(' · '),
    ], log => {
      const body = el('article', 'team-entry-body');
      const meta = el('div', 'feed-meta');
      const badge = el('span', 'feed-status', statusLabel[log.status] || log.status);
      badge.dataset.status = log.status;
      meta.append(el('strong', '', names[log.agent_id] || log.agent_id), badge, el('time', '', clock.format(log.created_at)));
      body.append(el('h3', 'feed-title', log.title), meta, el('p', 'feed-detail', log.detail || 'Sem detalhes adicionais.'));
      return body;
    }, 'Nenhuma atividade registrada para este filtro.');
  }

  function renderFilters(logs) {
    const bar = $('team-filters');
    bar.replaceChildren();
    for (const [id, label] of [['all', 'Todos'], ...Object.entries(personas).map(([key, p]) => [key, p.nick])]) {
      const button = el('button', 'team-filter', label);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(activeFilter === id));
      button.onclick = () => {
        activeFilter = id;
        for (const option of bar.children) option.setAttribute('aria-pressed', String(option === button));
        renderLogs(logs);
      };
      bar.append(button);
    }
  }

  function appendInspectorTabs(box, views) {
    const tabs = el('div', 'inspector-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Informações do agente');
    const entries = views.map(([key, label, panel]) => {
      const button = el('button', 'inspector-tab', label);
      button.type = 'button';
      button.id = 'agent-tab-' + key;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', 'agent-view-' + key);
      panel.id = 'agent-view-' + key;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);
      panel.tabIndex = 0;
      button.onclick = () => select(key);
      tabs.append(button);
      return { key, button, panel };
    });
    function select(key) {
      selectedView = key;
      for (const entry of entries) {
        const active = entry.key === key;
        entry.button.setAttribute('aria-selected', String(active));
        entry.button.tabIndex = active ? 0 : -1;
        entry.panel.hidden = !active;
      }
    }
    tabs.addEventListener('keydown', event => {
      const current = entries.findIndex(({ button }) => button === event.target);
      if (current < 0) return;
      const next = {
        ArrowLeft: (current + entries.length - 1) % entries.length,
        ArrowRight: (current + 1) % entries.length,
        Home: 0,
        End: entries.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(entries[next].key);
      entries[next].button.focus();
    });
    box.append(tabs, ...entries.map(({ panel }) => panel));
    select(selectedView);
  }

  function agentControls(agent, nick) {
    const controls = el('div', 'agent-actions');
    const select = el('select', 'form-select');
    select.disabled = busy;
    select.setAttribute('aria-label', `Frequência de ${nick}`);
    const minimum = { researcher: 360, analyst: 1440, partnerhunter: 10080 }[agent.id] || 1;
    for (const [value, label] of intervals.filter(([value]) => value >= minimum)) {
      const option = el('option', '', label);
      option.value = String(value);
      select.append(option);
    }
    select.value = String(Math.max(agent.interval_minutes, minimum));

    const toggle = el('button', 'btn btn-outline-secondary', agent.enabled ? 'Pausar' : 'Ativar');
    toggle.type = 'button';
    toggle.disabled = busy;
    toggle.onclick = () => send({ action: 'toggle', id: agent.id, enabled: !agent.enabled, interval: Number(select.value) }, `${nick} atualizada.`);
    select.onchange = () => send({ action: 'toggle', id: agent.id, enabled: Boolean(agent.enabled), interval: Number(select.value) }, `Frequência de ${nick} atualizada.`);

    if (agent.trigger !== 'event') controls.append(select);
    controls.append(toggle);
    return controls;
  }

  function openAgent(id, data, { reveal = false } = {}) {
    selectedAgent = id;
    renderCards(data);
    renderInspector(data);
    const inspector = $('agent-inspector');
    inspector.focus({ preventScroll: true });
    if (reveal || inspector.getBoundingClientRect().top > window.innerHeight - 130) {
      inspector.scrollIntoView({ block: 'start' });
    }
  }

  function renderCards(data) {
    const term = normalize($('team-search').value.trim());
    const filter = $('team-state').value;
    const needsAttention = agent => agent.enabled && ['blocked', 'error', 'warning'].includes(agent.status);
    const agents = data.agents.filter(agent => {
      const name = personas[agent.id]?.nick || '';
      return normalize(name+' '+agent.name+' '+agent.role).includes(term) &&
        (filter === 'all' || (filter === 'enabled' && agent.enabled) ||
          (filter === 'paused' && !agent.enabled) || (filter === 'attention' && needsAttention(agent)));
    });
    $('team-result-count').textContent = `${agents.length} de ${data.agents.length} agentes`;
    const cards = $('team-cards');
    const offset = cards.scrollLeft;
    cards.replaceChildren();
    if (!agents.length) cards.append(el('p', 'hint', 'Nenhum agente corresponde aos filtros.'));
    for (const agent of agents) {
      const p = personas[agent.id] || personas.researcher;
      const isSelected = selectedAgent === agent.id;
      const isWorking = busy && (workingId === 'all' || workingId === agent.id);
      const details = el('button', 'agent-open agent-roster-item');
      details.type = 'button';
      details.dataset.agent = agent.id;
      details.style.setProperty('--agent-color', p.color);
      details.setAttribute('aria-pressed', String(isSelected));
      details.setAttribute('aria-controls', 'agent-inspector');
      details.onclick = () => openAgent(agent.id, data);
      const title = el('span', 'agent-roster-title');
      title.append(el('strong', '', p.nick), el('span', 'agent-role', agent.role));
      const status = el('span', 'agent-roster-status', isWorking ? 'Em execução' : !agent.enabled ?
        'Pausado' : statusLabel[agent.status] || 'Ativo · sem execução');
      status.dataset.status = isWorking ? 'running' : agent.enabled ? agent.status : 'paused';
      const avatar = avatarNode('agent-avatar', agent.id, 'span');
      avatar.setAttribute('aria-hidden', 'true');
      details.append(avatar, title, status);
      cards.append(details);
    }
    cards.scrollLeft = offset;
  }

  function render(data) {
    latestData = data;
    const pill = $('team-provider-pill');
    const statusText = $('team-provider-status');
    if (data.configured) {
      pill.dataset.state = 'ok';
      statusText.textContent = 'Gemini configurado';
    } else {
      pill.dataset.state = 'error';
      statusText.textContent = 'Chave GEMINI_API_KEY pendente';
    }
    const enabledCount = data.agents.filter((a) => a.enabled).length;
    $('team-active-count').textContent = `${enabledCount}/${data.agents.length} ativas`;

    renderCards(data);
    $('team-run-all').disabled = busy || !enabledCount;
    renderInspector(data);
    renderProposals(data.proposals || []);
    renderConversations(data.messages || [], data.proposals || []);
    renderFilters(data.logs);
    renderLogs(data.logs);
  }

  async function load() {
    if (busy) return;
    $('team-refresh').disabled = true;
    window.adminFeedback.set('team-message', 'Buscando atividade dos agentes…', 'loading');
    const clearSkeleton = window.adminFeedback.skeleton('team-cards');
    try {
      const data = await api();
      if (!busy) {
        render(data);
        if(linkedAgent){
          const target=linkedAgent;
          linkedAgent=null;
          if(data.agents.some(agent=>agent.id===target))openAgent(target,data,{reveal:true});
        }
        window.adminFeedback.set('team-message', '');
      }
    } catch (e) {
      if (!busy) window.adminFeedback.set('team-message', e.message);
    } finally {
      clearSkeleton();
      $('team-refresh').disabled = busy;
    }
  }

  async function send(payload, okMsg) {
    if (busy) return;
    busy = true;
    $('team-refresh').disabled = true;
    workingId = payload.action === 'run' ? payload.id : null;
    $('team-run-all').disabled = true;
    if (latestData) render(latestData);
    window.adminFeedback.set('team-message', 'Ecossistema trabalhando… aguarde alguns segundos.', 'loading');
    try {
      const data = await api({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      busy = false;
      workingId = null;
      $('team-run-all').disabled = false;
      render(data);
      if (Array.isArray(data.outcomes)) {
        const counts = data.outcomes.reduce((totals,entry) => {
          totals[entry.status]=(totals[entry.status]||0)+1;
          return totals;
        },{});
        const labels={ok:'concluído(s)',warning:'com alerta',blocked:'bloqueado(s)',error:'com erro',busy:'já em execução',skipped:'sem tarefa pendente ou fora do horário'};
        const summary = Object.entries(counts).map(([status,count])=>count+' '+(labels[status]||status)).join(' · ')||'Nenhum agente ativo.';
        window.adminFeedback.set('team-message', summary, 'info');
      } else window.adminFeedback.set('team-message', data.taskResult?.title || okMsg, 'success');
    } catch (e) {
      busy = false;
      workingId = null;
      $('team-run-all').disabled = false;
      if (latestData) render(latestData);
      window.adminFeedback.set('team-message', e.message, 'error');
    } finally {
      $('team-refresh').disabled = false;
    }
  }

  $('team-refresh').onclick = load;
  for (const [id,event] of [['team-search','input'],['team-state','change']]) {
    $(id).addEventListener(event, () => { if (latestData) renderCards(latestData); });
  }
  $('team-proposal-state').onchange = () => { if (latestData) renderProposals(latestData.proposals || []); };
  $('team-conversation-search').oninput = () => {
    if (latestData) renderConversations(latestData.messages || [], latestData.proposals || []);
  };
  $('team-run-all').onclick = () => send({ action: 'run', id: 'all' }, 'Todos os especialistas finalizaram a rodada.');
  setInterval(() => {
    if (busy || document.hidden || !latestData || document.activeElement?.closest('#especialistas, #team-proposals-panel, #team-conversations-panel, #diario')) return;
    const hasLive = (latestData.agents || []).some((a) => a.enabled && Number(a.interval_minutes) === 1);
    if (hasLive) api().then(d => { if (!busy && !document.activeElement?.closest('#especialistas, #team-proposals-panel, #team-conversations-panel, #diario')) render(d); }).catch(() => {});
  }, 15000);
  load();
})();
