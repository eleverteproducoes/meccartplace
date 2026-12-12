async function updateOffers() {
  const response = await fetch('/api/offers');
  if (!response.ok) return;
  const { offers } = await response.json();
  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  document.querySelectorAll('[data-product]').forEach(card => {
    const offer = offers?.[card.dataset.product];
    if (!offer || !Number.isFinite(offer.price) || offer.price <= 0
      || !/^https:\/\/meli\.la\/[A-Za-z0-9]+$/.test(offer.link)) return;
    const detail = card.querySelector('.offer-detail');
    const button = card.querySelector('.product-button');
    detail.textContent = currency.format(offer.price) + ' · Preço consultado, sem frete';
    detail.hidden = false;
    button.href = offer.link;
  });
}

updateOffers().catch(() => {
  // The catalog remains available with its original affiliate links.
});
