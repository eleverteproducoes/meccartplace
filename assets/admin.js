const products = {
  'lattafa-yara': 'Lattafa Yara',
  'lattafa-asad': 'Lattafa Asad',
  'redmi-buds-6-play': 'Redmi Buds 6 Play',
  'apple-usb-c-20w': 'Adaptador Apple USB-C 20W',
};
const chart = document.getElementById('activity');
const status = document.getElementById('status');
const numbers = new Intl.NumberFormat('pt-BR');
const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

function draw(tag, attributes, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text !== undefined) element.textContent = text;
  chart.append(element);
  return element;
}

function drawActivity(bucket, rows) {
  const first = bucket - 11;
  const slots = Array.from({ length: 12 }, () => ({ views: 0, clicks: 0 }));
  for (const row of rows) {
    const slot = slots[row.bucket - first];
    if (slot) slot[row.event === 'view' ? 'views' : 'clicks'] += row.total;
  }
  const step = Math.max(1, Math.ceil(Math.max(...slots.flatMap(({ views, clicks }) => [views, clicks])) / 4));
  chart.replaceChildren();
  for (let tick = 0; tick <= 4; tick++) {
    const y = 198 - 44 * tick;
    draw('line', { x1: 48, x2: 710, y1: y, y2: y, stroke: '#494652' });
    draw('text', { x: 42, y: y + 4, 'text-anchor': 'end' }, tick * step);
  }
  slots.forEach((slot, index) => {
    const x = 58 + index * 54;
    for (const [offset, value, color] of [[0, slot.views, '#f3cb79'], [18, slot.clicks, '#a6c4fa']]) {
      const height = (value / step) * 44;
      const bar = draw('rect', { x: x + offset, y: 198 - height, width: 15, height, fill: color });
      const label = document.createElementNS(chart.namespaceURI, 'title');
      label.textContent = time.format((first + index) * 300000) + ' · ' + value + (offset ? ' cliques' : ' visualizações');
      bar.append(label);
    }
    if (index % 2 === 0 || index === 11) draw('text', { x: x + 17, y: 224, 'text-anchor': 'middle' }, time.format((first + index) * 300000));
  });
}

function render(data) {
  const totals = new Map(data.daily.map(({ event, total }) => [event, total]));
  const clicks = Object.keys(products).reduce((sum, id) => sum + (totals.get(id) ?? 0), 0);
  document.getElementById('views').textContent = numbers.format(totals.get('view') ?? 0);
  document.getElementById('clicks').textContent = numbers.format(clicks);
  document.getElementById('recent').textContent = numbers.format(data.recent);
  const body = document.getElementById('products');
  body.replaceChildren();
  for (const [id, name] of Object.entries(products)) {
    const row = body.insertRow();
    row.insertCell().textContent = name;
    row.insertCell().textContent = numbers.format(totals.get(id) ?? 0);
  }
  drawActivity(data.bucket, data.hourly);
}

async function refresh() {
  try {
    const response = await fetch('/admin/traffic', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    render(data);
    status.textContent = 'Atualizado às ' + time.format(data.updatedAt) + ' (São Paulo). Atualização a cada 15 segundos.';
  } catch (error) {
    status.textContent = 'Métricas indisponíveis. ' + (error.message || 'Aguardando nova consulta.');
  }
  setTimeout(refresh, 15000);
}

refresh();
