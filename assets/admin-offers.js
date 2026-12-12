const button = document.getElementById('check-offers');
const status = document.getElementById('offer-status');
const rows = document.getElementById('offer-rows');
const focus = new URLSearchParams(location.search).get('product');
const clearFocus = document.getElementById('offer-clear-focus');
const money = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});
const time = new Intl.DateTimeFormat('pt-BR', {
  dateStyle:'short', timeStyle:'short', timeZone:'America/Sao_Paulo',
});
const labels = {
  planned:'Rascunho', active:'Ativa', paused:'Pausada', finished:'Encerrada',
  voting:'Em votação', approved:'Aprovada', rejected:'Recusada', applied:'Publicada',
  unchanged:'Sem alteração', aligned:'Alinhado', attention:'Atenção',
};

function history(cell, offer) {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Ver histórico';
  details.append(summary);
  for (const [title, items] of [
    ['Campanhas', offer.campaigns.map(c => `${labels[c.status] ?? c.status} · ${c.name} · ${time.format(c.created)}`)],
    ['Conselho', offer.decisions.map(d => {
      const review = d.summary ? ` · CEO (${labels[d.verdict] ?? d.verdict}): ${d.summary}` : '';
      return `${labels[d.status] ?? d.status} · ${d.title} · ${time.format(d.created_at)}${review}`;
    })],
  ]) {
    const heading = document.createElement('strong');
    heading.textContent = title;
    const list = document.createElement('ul');
    for (const text of items.length ? items : ['Sem registros']) {
      const entry = document.createElement('li');
      entry.textContent = text;
      list.append(entry);
    }
    details.append(heading, list);
  }
  cell.append(details);
}

async function load() {
  button.disabled = true;
  status.textContent = 'Consultando…';
  try {
    const response = await fetch('/admin/offer-health', {cache:'no-store', signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Consulta indisponível');
    const {offers} = await response.json();
    rows.replaceChildren();
    let official = 0;
    const selected = focus && offers.find(offer => offer.id === focus);
    clearFocus.hidden = !selected;
    for (const offer of selected ? [selected] : offers) {
      const row = rows.insertRow();
      row.insertCell().textContent = offer.name;
      const price = row.insertCell();
      price.textContent = offer.checkedAt ? `${money.format(offer.amount / 100)} · ${time.format(offer.checkedAt)}` : 'Pendente';
      row.insertCell().textContent = offer.availability;
      const link = row.insertCell();
      try {
        const url = new URL(offer.link);
        const approved = ['https://mercadolivre.com.br','https://www.mercadolivre.com.br','https://produto.mercadolivre.com.br'].includes(url.origin) ||
          (url.origin==='https://meli.la' && /^\/[A-Za-z0-9]+$/.test(url.pathname));
        if(!approved)throw Error('Link inválido');
        const anchor = document.createElement('a');
        anchor.href = url.href;
        anchor.target = '_blank';
        anchor.rel = 'noopener sponsored';
        anchor.textContent = 'Abrir anúncio';
        link.append(anchor);
      } catch { link.textContent = 'Link a revisar'; }
      row.insertCell().textContent = offer.reason || 'Verificada pelo monitor';
      const action = row.insertCell();
      history(action, offer);
      const record = document.createElement('a');
      record.className = 'btn btn-sm btn-outline-secondary';
      record.href = '/admin/marketing?product='+encodeURIComponent(offer.id)+'#oferta-instagram';
      record.textContent = 'Conferir preço no Marketing';
      action.append(record);
      if (offer.source === 'official') official++;
    }
    status.textContent = selected ? 'Exibindo: '+selected.name : (focus ? 'A oferta solicitada não está visível. ' : '')+`${official} de ${offers.length} ofertas confirmadas pelo monitor`;
  } catch {
    rows.replaceChildren();
    status.textContent = 'Não foi possível consultar as ofertas.';
  } finally {
    button.disabled = false;
  }
}
button.addEventListener('click', load);
load();
