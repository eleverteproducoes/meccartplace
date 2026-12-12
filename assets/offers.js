async function updateOffers() {
  const response = await fetch('/api/offers');
  if (!response.ok) return;
  const { offers } = await response.json();
  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const time = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  });

  document.querySelectorAll('[data-product]').forEach(card => {
    const offer = offers?.[card.dataset.product];
    const detail = card.querySelector('.offer-detail');
    const button = card.querySelector('.product-button');
    if (!detail || !button || !offer || !Number.isFinite(offer.price) || offer.price <= 0
      || offer.link !== button.href || !Number.isFinite(offer.checkedAt)) return;
    const remaining = offer.checkedAt + 3600000 - Date.now();
    if (remaining <= 0 || remaining > 3600000) return;
    detail.textContent = currency.format(offer.price) + ' · Verificado em '
      + time.format(offer.checkedAt) + ' · Sem frete';
    detail.hidden = false;
    setTimeout(() => { detail.hidden = true; }, remaining);
  });
}

updateOffers().catch(() => {});
