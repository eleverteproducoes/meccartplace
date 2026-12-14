import { agentNames } from './decision-model.js';

const $ = id => document.getElementById('social-team-' + id);
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const formats = { story: 'Story', reel: 'Reel', both: 'Story e Reel' };
const channels = { instagram: 'Instagram', facebook: 'Facebook' };
const statuses = { open: 'Aguardando Maya', preparing: 'Em produção', prepared: 'Criativo preparado',
  awaiting_review: 'Em revisão', reviewed: 'Liberada para envio manual', rejected: 'Recusada' };
const views = [...document.querySelectorAll('[data-social-view]')];
let dashboard;
let selected = 'copywriter';
let view = 'activity';
let busy = false;

function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function link(label, href) {
  const item = node('a', label, 'btn btn-outline-secondary');
  item.href = href;
  return item;
}

function profile(agent) {
  const [title, description, href, shortcut] = dashboard.roles[agent.id];
  $('profile').replaceChildren(node('h3', agentNames[agent.id] || agent.id),
    node('strong', title), node('p', description, 'hint'));
  const shortcuts = $('shortcuts');
  shortcuts.replaceChildren(link(shortcut, href),
    link('Ver agente no Ecossistema', '/admin/equipe?agent=' + encodeURIComponent(agent.id)));
  if (agent.id === 'copywriter') shortcuts.append(link('Abrir comentários do Instagram', '#instagram'));
  $('submit').disabled = busy || !agent.enabled || !dashboard.products.length;
}

function chart(agent) {
  const panel = $('activity');
  const peak = Math.max(1, ...agent.activity.map(day => day.total));
  const total = agent.activity.reduce((sum, day) => sum + day.total, 0);
  const heading = node('h4', 'Contribuições em briefings · 7 dias');
  const summary = node('p', total ? total + ' contribuições registradas no período.' : 'Nenhuma contribuição registrada no período.', 'hint');
  const graph = node('ul', '', 'social-team-chart');
  for (const day of agent.activity) {
    const label = day.date.slice(5).split('-').reverse().join('/');
    const column = node('li');
    const track = node('span', '', 'social-team-track');
    track.setAttribute('aria-hidden', 'true');
    const fill = node('span', '', 'social-team-bar');
    fill.style.height = day.total / peak * 100 + '%';
    track.append(fill);
    column.append(node('strong', String(day.total)), track, node('small', label));
    graph.append(column);
  }
  panel.replaceChildren(heading, summary, graph);
}

function queue(agent) {
  const box = $('queue');
  box.replaceChildren();
  const requests = dashboard.requests.filter(request => agent.id === 'copywriter' || request.contributors.includes(agent.id));
  for (const request of requests) {
    const card = node('article', '', 'team-entry-body social-team-task');
    const by = request.contributors.map(id => agentNames[id] || id).join(', ');
    card.append(node('h4', request.product),
      node('p', [channels[request.channel], formats[request.format], statuses[request.status] || request.status].join(' · '), 'hint'),
      node('p', request.reason, 'feed-detail'), node('p', [by, date.format(request.updated)].filter(Boolean).join(' · '), 'hint'));
    const actions = node('div', '', 'actions');
    if (request.creativeId) {
      actions.append(link('Revisar no Estúdio', '/admin/criativos#criativos-salvos'),
        link('Ver prévia', '/admin/publicacao?creative=' + encodeURIComponent(request.creativeId)));
    } else if (request.status === 'open' && agent.id === 'copywriter') {
      const run = node('button', 'Produzir com Maya', 'btn btn-primary');
      run.type = 'button';
      run.disabled = busy || !agent.enabled;
      run.onclick = () => send({ action: 'prepare', id: request.id }, 'Criativo pronto para revisão no Estúdio.');
      actions.append(run);
    }
    card.append(actions);
    box.append(card);
  }
  if (!requests.length) box.append(node('p', 'Nenhum briefing recente para este agente.', 'admin-empty'));
  if (agent.id === 'copywriter' && dashboard.replies.length) {
    box.append(node('h4', 'Respostas do Instagram'));
    for (const reply of dashboard.replies) {
      const row = node('p', '', 'social-team-task');
      row.append(node('strong', reply.title), node('span', statuses[reply.status] || reply.status, 'hint'));
      if (['awaiting_review','reviewed'].includes(reply.status))
        row.append(link('Abrir revisão', '/admin/revisoes?id=' + encodeURIComponent(reply.id) + '#propostas'));
      box.append(row);
    }
  }
}

function showView(next) {
  view = next;
  for (const button of views) {
    const active = button.dataset.socialView === view;
    button.setAttribute('aria-pressed', String(active));
    $(button.dataset.socialView).hidden = !active;
  }
}

function render() {
  const agent = dashboard.agents.find(item => item.id === selected) || dashboard.agents[0];
  if (!agent) { $('workspace').hidden = true; return; }
  selected = agent.id;
  const list = $('list');
  const offset = { top: list.scrollTop, left: list.scrollLeft };
  list.replaceChildren();
  for (const item of dashboard.agents) {
    const button = node('button', '', 'team-entry social-agent-row');
    button.type = 'button';
    button.dataset.agent = item.id;
    button.setAttribute('aria-pressed', String(item.id === selected));
    const avatar = item.id === 'ceo' ? node('span', 'CEO', 'social-agent-avatar') : node('img', '', 'social-agent-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    if (avatar instanceof HTMLImageElement) {
      avatar.src = '/assets/team/' + item.id + '.webp';
      avatar.alt = '';
      avatar.loading = 'lazy';
    }
    const info = node('span', '', 'social-agent-name');
    info.append(node('strong', agentNames[item.id] || item.id),
      node('span', dashboard.roles[item.id][0] + (item.enabled ? '' : ' · Pausado')));
    button.append(avatar, info);
    button.addEventListener('click', () => {
      selected = item.id;
      render();
      list.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    });
    list.append(button);
  }
  list.scrollTop = offset.top;
  list.scrollLeft = offset.left;
  const product = $('product').value;
  const placeholder = new Option('Escolha um produto', '');
  $('product').replaceChildren(placeholder, ...dashboard.products.map(item => new Option(item.name, item.id)));
  $('product').value = dashboard.products.some(item => item.id === product) ? product : '';
  profile(agent);
  chart(agent);
  queue(agent);
  $('workspace').hidden = false;
  showView(view);
}

async function api(body) {
  const response = await fetch('/admin/social-team-data', {
    cache: 'no-store',
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(result.error || 'Equipe de redes temporariamente indisponível.');
  return result;
}

async function refresh() {
  if (busy) return;
  $('refresh').disabled = true;
  window.adminFeedback.set('social-team-status', 'Carregando equipe de redes…', 'loading');
  try {
    dashboard = await api();
    render();
    window.adminFeedback.set('social-team-status', '');
  } catch (error) {
    window.adminFeedback.set('social-team-status', error.message, 'error');
  } finally {
    $('refresh').disabled = false;
  }
}

async function send(body, message) {
  if (busy) return;
  busy = true;
  $('refresh').disabled = true;
  render();
  window.adminFeedback.set('social-team-status', 'Registrando tarefa…', 'loading');
  try {
    await api(body);
    if (body.action === 'request') $('brief').value = '';
    try { dashboard = await api(); }
    catch {
      window.adminFeedback.set('social-team-status', message + ' Atualize a equipe para carregar a fila.', 'info');
      return;
    }
    showView('requests');
    window.adminFeedback.set('social-team-status', message, 'success');
  } catch (error) {
    window.adminFeedback.set('social-team-status', error.message, 'error');
  } finally {
    busy = false;
    $('refresh').disabled = false;
    render();
  }
}

for (const button of views) button.addEventListener('click', () => showView(button.dataset.socialView));
$('refresh').addEventListener('click', refresh);
$('form').addEventListener('submit', event => {
  event.preventDefault();
  send({ action: 'request', agent: selected, product: $('product').value,
    channel: $('channel').value, format: $('format').value, brief: $('brief').value }, 'Briefing encaminhado à Maya.');
});
window.addEventListener('social-draft-created', () => {
  if (dashboard && !busy && !$('refresh').disabled) refresh();
});
refresh();
