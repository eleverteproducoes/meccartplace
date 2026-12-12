import { agentNames, decisionImpact, decisionResult, impactNames, matchesDecision } from './decision-model.js';

(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  let busy = false;
  let loading = false;
  let data = { messages: [], agents: [], proposals: [] };
  const filters = ['chat-agent', 'chat-impact', 'chat-state'];
  const clock = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
  const name = id => agentNames[id] || id || 'Conselho';
  const badge = text => el('span', 'decision-pill', text);

  function avatar(id) {
    const box = el('span', 'council-avatar', name(id).slice(0, 2).toUpperCase());
    box.setAttribute('aria-hidden', 'true');
    return box;
  }

  function renderMembers(agents) {
    const members = $('chat-members');
    members.replaceChildren();
    for (const agent of agents) {
      const row = el('div', 'chat-member');
      const info = el('div');
      info.append(el('strong', '', name(agent.id)), el('small', '', ' · ' + agent.role));
      row.append(avatar(agent.id), info);
      members.append(row);
    }
  }

  function card(row, message) {
    const item = el('article', 'decision-card');
    const meta = el('div', 'decision-meta');
    meta.append(badge(`${name(message?.from_agent || row.author_id)} → ${name(message?.to_agent || 'council')}`),
      badge(impactNames[decisionImpact(row)]),
      el('span', 'decision-pill decision-status', decisionResult(row).label));
    const date = message?.created_at ?? row.created_at;
    if (date > 0) meta.append(el('time', '', clock.format(date)));
    item.append(meta, el('h3', 'feed-title', message?.topic || row.title));
    const detail = message?.message || row.detail;
    if (detail) item.append(el('p', 'feed-detail', detail));
    if (message) return item;

    const votes = Object.entries(row.votes || {});
    if (votes.length) {
      const yes = votes.filter(([, vote]) => vote.approve).length;
      const disclosure = el('details', 'decision-votes');
      disclosure.append(el('summary', '', `${yes} a favor · ${votes.length - yes} contra`));
      const argumentsList = el('ul');
      for (const [id,vote] of votes)
        argumentsList.append(el('li', '', `${name(id)} · ${vote.approve ? 'A favor' : 'Contra'} · ${vote.reason || 'Sem justificativa registrada'}`));
      disclosure.append(argumentsList);
      item.append(disclosure);
    }
    if (row.executive_rationale) item.append(el('p', 'decision-rationale', 'Parecer do CEO: ' + row.executive_rationale));
    const state = decisionResult(row).group;
    if (state === 'review' || state === 'applied') {
      const link = el('a','btn btn-outline-secondary',state === 'applied' ? 'Abrir vitrine' : 'Abrir revisão');
      link.href = state === 'applied' ? '/' : '/admin/revisoes?id=' + encodeURIComponent(row.id) + '#propostas';
      item.append(link);
    }
    return item;
  }

  function renderFiltered() {
    const [agent, impact, status] = filters.map(id => $(id).value);
    const options = { agent, impact, status };
    const byId = new Map(data.proposals.map(proposal => [proposal.id, proposal]));
    const decisions = data.proposals.filter(row => matchesDecision(row, options));
    const applied = [], history = [];
    for (const row of decisions)
      (decisionResult(row).group === 'applied' ? applied : history).push(card(row));
    const messages = [];
    for (const message of [...data.messages].reverse()) {
      const proposal = byId.get(message.proposal_id);
      const row = {
        ...proposal, from_agent: message.from_agent, to_agent: message.to_agent,
        topic: message.topic, votes: {},
      };
      if (matchesDecision(row, options)) messages.push(card(row, message));
    }
    $('chat-count').textContent = `${decisions.length} deliberação(ões) · ${messages.length} mensagem(ns)`;
    const replace = (id, content, empty) => $(id).replaceChildren(...(content.length ? content : [el('p','admin-empty',empty)]));
    replace('chat-applied', applied, 'Nenhuma alteração aplicada nos filtros atuais.');
    replace('chat-decisions', history, 'Nenhuma deliberação nos filtros atuais.');
    replace('chat-feed', messages, 'Nenhuma mensagem nos filtros atuais.');
  }

  function render(next) {
    data = next;
    renderMembers(data.agents);
    renderFiltered();
  }

  async function load() {
    if (busy || loading) return;
    loading = true;
    window.adminFeedback.set('chat-status', 'Buscando o histórico do Conselho…', 'loading');
    const clearSkeleton = window.adminFeedback.skeleton('chat-feed');
    try {
      const r = await fetch('/admin/team-data?scope=council', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Falha ao carregar o Conselho.');
      render(data);
      window.adminFeedback.set('chat-status', '');
    } catch (e) {
      window.adminFeedback.set('chat-status', e.message);
    } finally {
      loading = false;
      clearSkeleton();
    }
  }

  async function discuss(topic) {
    if (busy || loading) return;
    busy = true;
    $('chat-send').disabled = true;
    window.adminFeedback.set('chat-status', 'Os agentes estão debatendo e votando no Conselho…', 'loading');
    try {
      const r = await fetch('/admin/team-data?scope=council', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'chatroom_discuss', topic }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.error || 'Erro ao debater.');
      $('chat-input').value = '';
      render(data);
      window.adminFeedback.set('chat-status', data.debateResult
        ? `Conselho decidiu: ${data.debateResult.decisionTitle} (${data.debateResult.approvals}/${data.debateResult.totalVotes} votos)`
        : 'Debate concluído.', 'info');
    } catch (e) {
      window.adminFeedback.set('chat-status', e.message, 'error');
    } finally {
      busy = false;
      $('chat-send').disabled = false;
    }
  }

  $('chat-form').onsubmit = (e) => {
    e.preventDefault();
    discuss($('chat-input').value.trim());
  };
  document.querySelectorAll('.chat-prompt-btn').forEach((btn) => {
    btn.onclick = () => discuss(btn.dataset.topic || '');
  });
  if ($('chat-audit')) {
    $('chat-audit').onclick = async () => {
      if (busy || loading) return;
      busy = true;
      $('chat-audit').disabled = true;
      $('chat-send').disabled = true;
      window.adminFeedback.set('chat-status', 'Conselho reunido analisando toda a operação (catálogo, tráfego, preços, redes e financeiro)…', 'loading');
      try {
        const r = await fetch('/admin/team-data?scope=council', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'council_audit' }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(data.error || 'Erro ao auditar operação.');
        render(data);
        window.adminFeedback.set('chat-status', data.debateResult
          ? `Resolução do Conselho: ${data.debateResult.decisionTitle} (${data.debateResult.approvals}/${data.debateResult.totalVotes} votos)`
          : 'Auditoria concluída.', 'info');
      } catch (e) {
        window.adminFeedback.set('chat-status', e.message, 'error');
      } finally {
        busy = false;
        $('chat-audit').disabled = false;
        $('chat-send').disabled = false;
      }
    };
  }
  $('chat-refresh').onclick = load;
  for (const id of filters) $(id).addEventListener('change', renderFiltered);
  load();
})();
