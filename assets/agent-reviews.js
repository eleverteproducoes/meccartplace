import { creativeReview } from './social-creative.js';
import { agentNames, impactNames, decisionNames, matchesDecision, catalogChangeKinds } from './decision-model.js';

const $ = id => document.getElementById(id);
const requested = new URLSearchParams(location.search).get('id');
const clock = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const filters = ['review-agent', 'review-impact', 'review-state'];
let focusPending = Boolean(requested);
let selectedId = requested;
let loading = false;
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
let queue = [];
let reviewing = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(label, href) {
  const node = element('a', label, 'btn btn-outline-secondary');
  node.href = href;
  return node;
}

function previewImage(src, alt) {
  const frame = element('div', undefined, 'review-photo');
  const image = element('img');
  const missing = element('p', 'Imagem indisponível', 'review-photo-empty');
  missing.hidden = true;
  image.alt = alt;
  image.loading = 'lazy';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('error', () => {
    image.hidden = true;
    missing.hidden = false;
  }, { once: true });
  image.src = src;
  frame.append(image, missing);
  return frame;
}

function productPreview(product) {
  const card = element('section', undefined, 'review-product');
  const figure = element('figure');
  figure.append(product.image ? previewImage(product.image, product.title || 'Produto em revisão') :
    element('div', 'Sem foto de produto', 'review-photo review-photo-empty'),
    element('figcaption', product.imageNote));
  const info = element('div', undefined, 'review-product-info');
  info.append(element('h4', product.title || 'Produto sem título'), element('p', product.description || 'Descrição ainda não informada.', 'feed-detail'));

  const facts = element('dl', undefined, 'review-product-facts');
  const price = product.price;
  for (const [label, value] of [
    ['Categoria', product.category || 'Não informada'],
    ['Vitrine', product.visibility],
    ['Preço', price?.label || 'Sem preço confirmado'],
  ]) {
    const field = element('div');
    field.append(element('dt', label), element('dd', value));
    facts.append(field);
  }
  info.append(facts);
  if (price) info.append(element('p', `Conferido em ${clock.format(price.checkedAt)} · ${price.source === 'official' ? 'Monitor de ofertas' : 'Conferência registrada'}`, 'hint'));
  if (product.listing) {
    const external = link('Abrir anúncio de origem', product.listing);
    external.target = '_blank';
    external.rel = 'noopener noreferrer';
    info.append(external);
  }
  if (product.source && (product.source.title || product.source.description)) {
    const source = element('details', undefined, 'decision-votes review-source');
    source.append(element('summary', 'Dados lidos no anúncio'));
    if (product.source.title) source.append(element('p', product.source.title));
    if (product.source.description) source.append(element('p', product.source.description, 'feed-detail'));
    info.append(source);
  }
  card.append(figure, info);
  return card;
}

function comparison(change, appliesToSite) {
  const row = element('section', undefined, 'review-change');
  row.append(element('h4', change.label));
  const pair = element('div', undefined, 'review-pair');
  for (const [key, label] of [['before',appliesToSite ? 'Atual no site' : 'Atual'], ['after','Proposta']]) {
    const side = element('div', undefined, 'review-value review-' + key);
    side.append(element('strong', label));
    const value = change[key];
    if (change.type === 'images' && value.length) {
      const gallery = element('div', undefined, 'review-gallery');
      for (const [index, src] of value.entries()) {
        gallery.append(previewImage(src, change.label + ' · ' + label + ' ' + (index + 1)));
      }
      side.append(gallery);
    } else {
      side.append(element('p', change.type === 'images' ? 'Sem imagem disponível' : value ?? 'Sem valor disponível'));
    }
    pair.append(side);
  }
  row.append(pair);
  return row;
}

function votesBlock(item) {
  const votes = Object.entries(item.votes || {});
  if (!votes.length) return null;
  const approvals = votes.filter(([, vote]) => vote.approve).length;
  const section = element('details', undefined, 'decision-votes');
  section.append(element('summary', `Conselho · ${approvals} a favor · ${votes.length - approvals} contra`));
  const list = element('ul');
  for (const [id,vote] of votes)
    list.append(element('li', `${agentNames[id] || id} · ${vote.approve ? 'A favor' : 'Contra'} · ${vote.reason || 'Sem justificativa registrada'}`));
  section.append(list);
  return section;
}

async function removeProposal(item, button) {
  if (reviewing || loading || !window.confirm('Excluir esta proposta da fila de revisão?')) return;
  reviewing = true;
  button.disabled = true;
  button.textContent = 'Excluindo…';
  window.adminFeedback.set('review-status', 'Excluindo proposta…', 'loading');
  try {
    const response = await fetch('/admin/review-data', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(result.error || 'Falha ao excluir.');
    selectedId = null;
    await load('Proposta excluída da fila.', 'success');
  } catch (error) {
    window.adminFeedback.set('review-status', error.message, 'error');
    button.disabled = false;
    button.textContent = 'Excluir';
  } finally {
    reviewing = false;
  }
}

async function submit(item, approve, actions) {
  if (reviewing || loading) return;
  reviewing = true;
  $('review-refresh').disabled = true;
  const buttons = actions.querySelectorAll('button');
  buttons.forEach(button => { button.disabled = true; });
  window.adminFeedback.set('review-status', 'Registrando decisão…', 'loading');
  try {
    const response = await fetch('/admin/review-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, approve, revision: item.preview.revision ?? undefined, reviewFingerprint:item.reviewFingerprint ?? undefined }),
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 409) await load();
      throw Error(result.error || 'Falha na revisão.');
    }
    const label = result.detail || (approve ? 'Aprovação registrada.' : 'Proposta rejeitada.');
    await load(label, approve && result.status === 'rejected' ? 'error' : 'success');
  } catch (error) {
    window.adminFeedback.set('review-status', error.message, 'error');
  } finally {
    reviewing = false;
    $('review-refresh').disabled = false;
    buttons.forEach(button => { button.disabled = false; });
  }
}

function render(item) {
  const preview = item.preview;
  const section = element('article', undefined, 'review-entry decision-card');
  section.tabIndex = -1;
  section.dataset.focused = String(item.id === requested || Boolean(requested && item.selected_match));
  const meta = element('div', undefined, 'decision-meta');
  meta.append(element('span', agentNames[item.author_id] || item.author_id, 'decision-pill'),
    element('span', impactNames[preview.impact], 'decision-pill'),
    element('span', preview.result.label, 'decision-pill decision-status'));
  if (item.created_at > 0) meta.append(element('time', clock.format(item.created_at)));
  section.append(meta, element('h3', item.title));
  if (item.versionChanges?.length)
    section.append(element('p','Nova versão · Alterado: '+item.versionChanges.join(', ')+'. A revisão anterior não é transferida.','review-alert'));
  if(item.duplicateCount){
    const history=element('details',undefined,'decision-votes');
    history.append(element('summary',item.duplicateCount+' ocorrência(s) idêntica(s) agrupada(s)'));
    const list=element('ul');
    for(const entry of item.occurrences||[]){
      const actors=Object.entries(entry.votes||{}).map(([id,vote])=>(agentNames[id]||id)+': '+(vote.approve?'a favor':'contra')+(vote.reason?' · '+vote.reason:''));
      const status={voting:'Em votação',approved:'Aprovada pelo conselho',awaiting_review:'Aguardando revisão',reviewed:'Revisada',rejected:'Recusada',applied:'Aplicada',sent:'Envio registrado',unchanged:'Sem mudança'};
      const title=[agentNames[entry.author_id]||entry.author_id, clock.format(entry.created_at),status[entry.status]||entry.status].join(' · ');
      const row=element('li',title);
      if(actors.length){
        const votes=element('ul');
        for(const actor of actors) votes.append(element('li',actor));
        row.append(votes);
      }
      list.append(row);
    }
    history.append(list);
    if(item.duplicateCount>12)history.append(element('p','Mostrando as 12 ocorrências mais recentes. O total mantém todo o histórico.','hint'));
    section.append(history);
  }

  if (preview.product) section.append(productPreview(preview.product));
  section.append(element('p', [decisionNames[item.kind], item.detail].filter(Boolean).join(' · '), 'feed-detail'));

  const path = element('ol', undefined, 'review-path');
  path.setAttribute('aria-label', 'Caminho da alteração');
  for (const part of preview.path) path.append(element('li', part));
  section.append(path);

  const links = element('div', undefined, 'actions');
  if (preview.siteUrl) links.append(link('Ver na vitrine', preview.siteUrl));
  links.append(link('Abrir área afetada', preview.editorUrl));
  if (item.kind === 'social_reply') {
    const url = URL.parse(item.payload.url || '');
    if (url && ['https://www.instagram.com','https://instagram.com'].includes(url.origin)) {
      const external = link('Abrir publicação no Instagram', url.origin + url.pathname);
      external.target = '_blank';
      external.rel = 'noopener noreferrer';
      links.append(external);
    }
  }
  section.append(links);
  for (const alert of preview.alerts) section.append(element('p', alert, 'review-alert'));
  if (item.kind === 'social_reply' && item.payload.comment) section.append(element('p', 'Comentário original: ' + item.payload.comment));
  if (preview.changes.length && (item.kind !== 'create_product' || !preview.product)) {
    const compare = element('details', undefined, 'review-comparison');
    compare.open = catalogChangeKinds.includes(item.kind);
    compare.append(element('summary', 'Antes e depois'));
    for (const change of preview.changes) compare.append(comparison(change, catalogChangeKinds.includes(item.kind)));
    section.append(compare);
  }
  if (item.kind === 'social_creative' && Array.isArray(item.payload.scenes)) section.append(creativeReview(item));
  const votes = votesBlock(item);
  if (votes) section.append(votes);
  if (item.executive_rationale) section.append(element('p', 'Parecer do CEO: ' + item.executive_rationale, 'decision-rationale'));
  if (item.kind === 'social_reply' && item.status === 'reviewed') {
    const actions = element('div', undefined, 'actions');
    const text = element('textarea', undefined, 'form-control');
    text.value = item.payload.reply || '';
    text.readOnly = true;
    text.setAttribute('aria-label','Resposta aprovada');
    const copy = element('button','Copiar resposta aprovada','btn btn-primary');
    copy.type = 'button';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(text.value); copy.textContent = 'Resposta copiada'; }
      catch { text.select(); }
    };
    const record = element('button','Registrar envio manual','btn btn-outline-secondary');
    record.type = 'button';
    const message = element('p','','hint');
    message.setAttribute('role','status');
    record.onclick = async () => {
      if (!window.confirm('Você já enviou esta resposta no Instagram?')) return;
      record.disabled = true;
      try {
        const response = await fetch('/admin/review-data',{
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({action:'record_reply_sent',id:item.id}),
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        message.textContent = 'Envio registrado no painel.';
        record.hidden = true;
      } catch (error) { message.textContent = error.message; record.disabled = false; }
    };
    actions.append(copy,record);
    section.append(text,actions,message);
  }
  if (['reviewed','sent'].includes(item.status)) {
    const doneActions = element('div', undefined, 'actions review-actions');
    const delBtn = element('button', 'Excluir da fila', 'btn btn-outline-danger');
    delBtn.type = 'button';
    delBtn.onclick = () => removeProposal(item, delBtn);
    if (!item.duplicateCount) doneActions.append(delBtn);
    section.append(doneActions);
    return section;
  }
  if (!item.actionable) section.append(element('p', item.ceoSupported
    ? 'Confira a sugestão e faça o ajuste pelo editor ou pelo monitor de ofertas.'
    : 'A alteração ainda precisa de decisão favorável do CEO.', 'hint'));
  const actions = element('div', undefined, 'actions review-actions');
  const appliesToSite = catalogChangeKinds.includes(item.kind);
  const approveLabel = appliesToSite ? 'Aprovar e aplicar no site' :
    item.kind === 'campaign_draft' ? 'Aprovar e criar rascunho' : item.kind === 'seo_guide' ? 'Aprovar e publicar guia' : 'Liberar para uso manual';
  for (const approve of item.actionable ? [true,false] : [false]) {
    const button = element('button', approve ? approveLabel : 'Rejeitar', approve ? 'btn btn-primary' : 'btn btn-outline-secondary');
    button.type = 'button';
    button.disabled = approve && appliesToSite && preview.revision === null;
    button.onclick = () => submit(item, approve, actions);
    actions.append(button);
  }
  const delPending = element('button', 'Excluir', 'btn btn-outline-danger');
  delPending.type = 'button';
  delPending.onclick = () => removeProposal(item, delPending);
  if (!item.duplicateCount) actions.append(delPending);
  section.append(actions);
  return section;
}

function renderFiltered() {
  const [agent, impact, status] = filters.map(id => $(id).value);
  const term = normalize($('review-search').value.trim());
  const visible = queue.filter(item => (matchesDecision(item, { agent, impact, status }) || (agent && item.occurrences?.some(x=>x.author_id===agent) && matchesDecision(item, { agent:'', impact, status }))) &&
    normalize([item.title, item.preview.product?.title, item.preview.product?.category].join(' ')).includes(term));
  $('review-count').textContent = `${visible.length} de ${queue.length} propostas`;

  const list = $('review-list');
  const detail = $('review-detail');
  list.replaceChildren();
  detail.hidden = !visible.length;
  if (!visible.length) {
    list.append(element('p', queue.length ? 'Nenhuma proposta corresponde aos filtros.' : 'Nenhuma proposta pendente.', 'admin-empty'));
    detail.replaceChildren();
    return;
  }
  const buttons = new Map();
  function select(item, reveal = false) {
    selectedId = item.id;
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === selectedId));
    const card = render(item);
    detail.replaceChildren(card);
    if (reveal && detail.getBoundingClientRect().top > innerHeight - 100) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'start' });
    }
  }
  for (const item of visible) {
    const button = element('button', undefined, 'team-entry');
    button.type = 'button';
    button.setAttribute('aria-controls', 'review-detail');
    button.append(element('strong', item.preview.product?.title || item.title),
      element('span', [decisionNames[item.kind], item.preview.result.label, item.duplicateCount ? '+'+item.duplicateCount+' idêntica(s)' : '', item.versionChanges?.length?'Nova versão':''].filter(Boolean).join(' · ')));
    button.onclick = () => select(item, true);
    buttons.set(item.id, button);
    list.append(button);
  }
  select(visible.find(item => item.id === selectedId) || visible[0]);
}

async function load(message, tone) {
  if (loading) return;
  loading = true;
  $('review-refresh').disabled = true;
  window.adminFeedback.set('review-status', 'Buscando propostas…', 'loading');
  try {
    const params = new URLSearchParams({ scope: 'reviews' });
    if (selectedId) params.set('id', selectedId);
    const response = await fetch('/admin/team-data?' + params, { cache: 'no-store' });
    if (!response.ok) throw Error('Fila de revisão indisponível.');
    const data = await response.json();
    queue = data.items;
    if(selectedId && !queue.some(item=>item.id===selectedId)) selectedId=queue.find(item=>item.selected_match)?.id || selectedId;
    $('review-alerts').replaceChildren(...(data.alerts.length ? data.alerts.map(agent =>
      element('li', agent.name + ' · ' + (agent.status === 'blocked' ? 'Execução bloqueada' : 'Falha na execução'))) :
      [element('li', 'Nenhuma falha urgente no momento.')]));
    renderFiltered();
    if (focusPending) {
      focusPending = false;
      const target = $('review-items').querySelector('[data-focused=true]');
      if (target) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'start' }); }
      else message ||= 'A proposta solicitada saiu da fila de revisão.';
    }
    window.adminFeedback.set('review-status', message || '', tone);
  } catch (error) {
    window.adminFeedback.set('review-status', error.message, 'error');
  } finally {
    loading = false;
    $('review-refresh').disabled = reviewing;
  }
}

for (const id of filters) $(id).addEventListener('change', renderFiltered);
$('review-search').addEventListener('input', renderFiltered);
$('review-refresh').onclick = () => load();
load();

