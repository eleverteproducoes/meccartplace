import { channels } from './marketing-model.js';

const $ = id => document.getElementById('experiment-' + id);
const dates = value => value.split('-').reverse().join('/');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decisions = { repeat: 'Repetir', adjust: 'Ajustar', stop: 'Encerrar', inconclusive: 'Dados insuficientes' };
const make = (tag, text, cls) => { const node = document.createElement(tag); if (text) node.textContent = text; if (cls) node.className = cls; return node; };
let data = null, submit, busy = false;
const fields = $('fields'), dialog = $('dialog');

async function request(body) {
  const response = await fetch('/admin/experiment-data', {
    headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
    cache: 'no-store', ...(body && { method: 'POST', body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(result.error || 'Caderno indisponível.');
  return result;
}

function field(label, tag, type, options = [], required = true) {
  const wrap = make('label', label);
  const input = make(tag, null, 'form-control');
  if (type) input.type = type;
  for (const [value, text] of options) input.add(new Option(text, value));
  input.required = required;
  wrap.append(input); fields.append(wrap);
  return input;
}

function open(row = null) {
  fields.replaceChildren(); $('error').textContent = '';
  $('title').textContent = row ? 'Registrar conclusão (Rafaela)' : 'Planejar experimento';
  if (row) {
    const options = Object.entries(decisions).filter(([key]) => data.today > row.ends || key === 'inconclusive');
    const decision = field('Decisão', 'select', null, options);
    const conclusion = field('Conclusão e próximo passo', 'textarea'); conclusion.maxLength = 500;
    submit = () => ({ action: 'close', id: row.id, decision: decision.value, conclusion: conclusion.value });
  } else {
    const name = field('Nome', 'input', 'text'); name.maxLength = 80;
    const variable = field('Variável testada', 'input', 'text', [], false); variable.maxLength = 120; variable.placeholder = 'Ex.: Gancho inicial do Story';
    const hypothesis = field('Hipótese', 'textarea'); hypothesis.maxLength = 300;
    const campaign = field('Campanha da oferta', 'select', null, data.campaigns.map(c => [c.id, c.name + ' · ' + (channels[c.channel] || c.channel)]));
    const starts = field('Início (UTC)', 'input', 'date'); starts.value = data.today;
    const ends = field('Fim (UTC)', 'input', 'date');
    ends.value = new Date(Date.parse(data.today) + 6 * 86400000).toISOString().slice(0, 10);
    starts.addEventListener('change', () => { ends.min = starts.value; });
    ends.min = starts.value;
    const id = crypto.randomUUID();
    submit = () => ({ action: 'create', id, name: name.value, variable: variable.value, hypothesis: hypothesis.value, campaign: campaign.value, starts: starts.value, ends: ends.value });
  }
  dialog.showModal();
  fields.querySelector('input,textarea,select')?.focus();
}

async function load() {
  try { data = await request(); render(); }
  catch (error) { $('status').textContent = error.message; }
}

function render() {
  $('status').textContent = !data.campaigns.length ? 'Crie uma campanha específica para um produto para iniciar um teste.' :
    !data.rows.length ? 'Nenhum experimento registrado.' : '';
  $('new').disabled = !data.campaigns.length;
  const pilotBtn = $('pilot');
  if (pilotBtn) pilotBtn.disabled = busy;
  $('list').replaceChildren(...data.rows.map(row => {
    const item = make('article', null, 'marketing-campaign');
    item.append(make('h3', row.name), make('p', row.hypothesis));
    if (row.variable) item.append(make('p', 'Variável testada: ' + row.variable, 'hint'));
    item.append(make('p', row.campaign_name + ' · ' + (channels[row.channel] || row.channel) + ' · ' + dates(row.starts) + ' a ' + dates(row.ends), 'hint'));

    const attrText = row.attributionAvailable
      ? `Estimada: ${money.format((row.estimated || 0) / 100)} · Confirmada: ${money.format((row.confirmed_only || 0) / 100)} · Recebida: ${money.format((row.received || 0) / 100)}`
      : 'Atribuição confirmada indisponível';
    item.append(make('p', `${row.views} visitas · ${row.clicks} cliques na oferta · ${attrText}`));

    if (Array.isArray(row.variants) && row.variants.length) {
      const varBox = make('div', null, 'hint');
      for (const v of row.variants) {
        const vAttr = (v.estimated + v.confirmedOnly + v.received) > 0
          ? `Est. ${money.format(v.estimated / 100)} / Conf. ${money.format(v.confirmedOnly / 100)} / Rec. ${money.format(v.received / 100)}`
          : 'Atribuição indisponível';
        varBox.append(make('p', `${v.label || 'Variante'}: ${v.hook || v.name || v.campaignId} · ${v.views} visitas · ${v.clicks} cliques · ${vAttr}`));
      }
      item.append(varBox);
    }

    if (Array.isArray(row.creativeIds) && row.creativeIds.length) {
      const link = make('a', `Ver ${row.creativeIds.length} criativo(s) vinculado(s) →`, 'btn btn-sm btn-outline-secondary');
      link.href = '/admin/criativos';
      item.append(link);
    }

    if (row.decision) item.append(make('strong', decisions[row.decision] || row.decision), make('p', row.conclusion));
    else {
      const state = data.today < row.starts ? 'Planejado' : data.today <= row.ends ? 'Em observação' : 'Pronto para concluir';
      const close = make('button', 'Registrar conclusão', 'btn btn-outline-secondary'); close.type = 'button'; close.onclick = () => open(row);
      item.append(make('p', state, 'hint'), close);
    }
    return item;
  }));
}

$('new').onclick = () => open();
const pilotBtn = $('pilot');
if (pilotBtn) {
  pilotBtn.onclick = async () => {
    if (busy) return;
    busy = true; pilotBtn.disabled = true; $('status').textContent = 'Criando piloto A/B de 7 dias…';
    try { data = await request({ action: 'create_ab_pilot' }); render(); document.dispatchEvent(new CustomEvent('marketing-saved')); }
    catch (error) { $('status').textContent = error.message; }
    finally { busy = false; pilotBtn.disabled = false; }
  };
}
$('cancel').onclick = () => { if (!busy) dialog.close(); };
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
$('form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !submit) return;
  busy = true; $('save').disabled = $('cancel').disabled = true; $('error').textContent = '';
  try { data = await request(submit()); dialog.close(); render(); }
  catch (error) { $('error').textContent = error.message; }
  finally { busy = false; $('save').disabled = $('cancel').disabled = false; }
});
document.addEventListener('marketing-saved', load);
load();
