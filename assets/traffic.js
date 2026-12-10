function recordTraffic(event) {
  navigator.sendBeacon('/api/traffic', event);
}

recordTraffic('view');
document.querySelectorAll('[data-product] .product-button').forEach(link => {
  const product = link.closest('[data-product]').dataset.product;
  link.addEventListener('click', () => recordTraffic(product));
  link.addEventListener('auxclick', event => {
    if (event.button === 1) recordTraffic(product);
  });
});
