const byId = id => document.getElementById(id);
const chart = byId('activity');
const status = byId('status');
const periods = document.querySelector('.periods');
const integers = new Intl.NumberFormat('pt-BR');
const decimals = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
let request;
let timer;
let lastData;
const themeColor = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function draw(tag, attributes, text, parent = chart) {
  const element = document.createElementNS(chart.namespaceURI, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function drawActivity({ start, interval, slots, timeline }) {
  const points = Array.from({ length: slots }, () => [0, 0]);
  for (const { slot, event, total } of timeline) {
    if (points[slot]) points[slot][event === 'view' ? 0 : 1] += total;
  }
  const maximum = Math.max(...points.flat());
  byId('empty-chart').hidden = maximum > 0;
  const step = Math.max(1, Math.ceil(maximum / 4));
  const narrow = chart.clientWidth < 480;
  const width = narrow ? 460 : 720;
  chart.setAttribute('viewBox', '0 0 ' + width + ' 252');
  const left = 52;
  const right = width - 30;
  const x = slot => left + (slot * (right - left)) / (slots - 1);
  const y = value => 212 - (value * 45) / step;
  chart.replaceChildren();
  draw('desc', {}, 'Cada ponto representa ' + interval + ' minutos. O último intervalo inclui o minuto atual.');
  for (let tick = 0; tick <= 4; tick++) {
    const value = tick * step;
    draw('line', { x1: left, x2: right, y1: y(value), y2: y(value), stroke: themeColor('--chart-grid') });
    draw('text', { x: left - 8, y: y(value) + 5, 'text-anchor': 'end' }, integers.format(value));
  }
  const labels = narrow ? 3 : 5;
  for (let tick = 0; tick < labels; tick++) {
    const slot = Math.round((tick * (slots - 1)) / (labels - 1));
    draw('text', { x: x(slot), y: 240, 'text-anchor': 'middle' }, time.format((start + slot * interval) * 60000));
  }
  [themeColor('--chart-views'), themeColor('--chart-clicks')].forEach((color, series) => {
    const coordinates = points.map((values, slot) => x(slot) + ',' + y(values[series]));
    draw('polyline', { points: coordinates.join(' '), fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
    points.forEach((values, slot) => {
      if (!values[series]) return;
      const dot = draw('circle', { cx: x(slot), cy: y(values[series]), r: 5, fill: color, class: 'chart-dot', tabindex: 0 });
      const label = time.format((start + slot * interval) * 60000) + ' · ' + integers.format(values[series]) +
        (series === 0 ? ' visualizações' : ' cliques');
      dot.setAttribute('aria-label', label);
      draw('title', {}, label, dot);
    });
  });
  byId('chart-period').textContent = 'Intervalos de ' + interval + ' min · Horário de São Paulo';
}

function totalClicks(totals) {
  let total = 0;
  for (const [event, count] of totals) {
    if (event !== 'view') total += count;
  }
  return total;
}

function describeChange(current, previous) {
  if (!previous) return current ? 'Período anterior sem registros' : 'Sem registros nos dois períodos';
  const change = ((current - previous) / previous) * 100;
  if (Math.abs(change) < 0.05) return 'Estável em relação ao período anterior';
  return (change > 0 ? '+' : '') + decimals.format(change) + '% vs. período anterior';
}

function drawPie(id, rows, total) {
  const panel = byId(id);
  panel.replaceChildren();
  if (!total) {
    panel.textContent = 'Nenhum clique registrado neste período.';
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 360;
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  const legend = document.createElement('ul');
  const palette = document.documentElement.dataset.bsTheme === 'dark' ? ['#91adff','#5ed2c3','#f1c16c','#f29db9','#bfabff','#74c5eb'] : ['#385bc9','#087d76','#b46a16','#b54773','#7653be','#1677a7'];
  let angle = -Math.PI / 2;
  rows.filter(row => row.count > 0).forEach(({ name, count }, index) => {
    const end = angle + 2 * Math.PI * count / total;
    const color = palette[index % palette.length];
    context.beginPath();
    context.moveTo(180, 180);
    context.arc(180, 180, 170, angle, end);
    context.closePath();
    context.fillStyle = color;
    context.fill();
    angle = end;
    const item = document.createElement('li');
    const marker = document.createElementNS(chart.namespaceURI, 'svg');
    marker.setAttribute('viewBox', '0 0 12 12');
    marker.setAttribute('aria-hidden', 'true');
    draw('circle', { cx: 6, cy: 6, r: 5, fill: color }, undefined, marker);
    item.append(marker, name + ' · ' + integers.format(count) + ' (' + decimals.format(count * 100 / total) + '%)');
    legend.append(item);
  });
  context.save(); context.globalCompositeOperation = 'destination-out'; context.beginPath(); context.arc(180,180,100,0,2*Math.PI); context.fill(); context.restore();
  panel.append(canvas, legend);
}

function render(data) {
  const current = new Map(data.current.map(({ event, total }) => [event, total]));
  const previous = new Map(data.previous.map(({ event, total }) => [event, total]));
  const views = current.get('view') ?? 0;
  const clicks = totalClicks(current);
  byId('views').textContent = integers.format(views);
  byId('clicks').textContent = integers.format(clicks);
  byId('recent').textContent = integers.format(data.recent);
  byId('click-rate').textContent = views ? decimals.format((clicks / views) * 100) : '—';
  byId('view-change').textContent = describeChange(views, previous.get('view') ?? 0);
  byId('click-change').textContent = describeChange(clicks, totalClicks(previous));
  const body = byId('product-rows');
  body.replaceChildren();
  const products = new Map(data.products.map(product => [product.id, product]));
  for (const id of current.keys()) {
    if (id !== 'view' && !products.has(id)) products.set(id, { name: 'Removido · ' + id, category: 'Produtos removidos' });
  }
  const sorted = [...products].map(([id, product]) => ({ ...product, count: current.get(id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
  const categories = new Map();
  for (const product of sorted) {
    categories.set(product.category, (categories.get(product.category) ?? 0) + product.count);
  }
  drawPie('product-pie', sorted, clicks);
  drawPie('category-pie', [...categories].map(([name, count]) => ({ name, count })), clicks);
  for (const { name, count } of sorted) {
    const row = body.insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = name;
    row.append(heading);
    row.insertCell().textContent = integers.format(count);
    const cell = row.insertCell();
    const share = clicks ? (count / clicks) * 100 : 0;
    const bar = document.createElement('progress');
    bar.max = 100;
    bar.value = share;
    bar.setAttribute('aria-hidden', 'true');
    cell.append(bar, decimals.format(share) + '%');
  }
  drawActivity(data);
}

async function refresh() {
  clearTimeout(timer);
  request?.abort();
  const active = new AbortController();
  request = active;
  byId('export-report').disabled = true;
  const hours = periods.querySelector(':checked').value;
  if (!lastData) window.adminFeedback.set('status', 'Buscando métricas…', 'loading');
  try {
    const response = await fetch('/admin/traffic?hours=' + hours, {
      cache: 'no-store',
      signal: AbortSignal.any([active.signal, AbortSignal.timeout(8000)]),
    });
    if (!response.ok) throw new Error(response.status === 401 ? 'Entre novamente para consultar as métricas.' : 'Falha ao carregar as métricas.');
    const data = await response.json();
    if (active.signal.aborted) return;
    lastData = data;
    render(data);
    byId('export-report').disabled = false;
    status.dataset.state = 'live';
    window.adminFeedback.set('status', 'Atualizado às ' + time.format(data.updatedAt) + ' (São Paulo)');
  } catch (error) {
    if (active.signal.aborted) return;
    status.dataset.state = 'error';
    window.adminFeedback.set('status', error.name === 'TimeoutError' ? 'A consulta demorou demais. Tentando novamente.' : error.message);
  } finally {
    if (!active.signal.aborted) timer = setTimeout(refresh, 15000);
  }
}

periods.addEventListener('change', () => {
  status.dataset.state = 'loading';
  window.adminFeedback.set('status', 'Buscando métricas do período…', 'loading');
  refresh();
});
document.addEventListener('control-theme-change', () => { if(lastData) render(lastData); });
document.addEventListener('admin-workspace-change', event => {
  if (event.detail === 'trafego' && lastData) drawActivity(lastData);
});
refresh();

byId('refresh-now').addEventListener('click', refresh);
byId('export-report').addEventListener('click', () => {
 const rows = [['Produto','Cliques','Participação'], ...Array.from(byId('product-rows').rows, row => Array.from(row.cells, cell => cell.textContent.trim()))];
 const csv = rows.map(row => row.map(value => { const safe = /^[=+@\-\t\r\n]/.test(value) ? "'" + value : value; return '"' + safe.replaceAll('"','""') + '"'; }).join(';')).join('\r\n');
 const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'})); const a=document.createElement('a'); a.href=url; a.download='meccartplace-trafego.csv'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
});
