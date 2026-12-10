const controls = document.querySelector('.catalog-controls');
const search = document.getElementById('catalog-search');
const category = document.getElementById('catalog-category');
const results = document.getElementById('catalog-results');
const catalog = document.querySelectorAll('[data-product]');

function normalizeSearch(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function filterProducts() {
  const words = normalizeSearch(search.value).split(/\s+/);
  let visible = 0;
  for (const card of catalog) {
    const text = normalizeSearch(card.querySelector('.product-info').textContent);
    const matchesCategory = !category.value || card.dataset.category === category.value;
    card.hidden = !matchesCategory || !words.every(word => text.includes(word));
    if (!card.hidden) visible++;
  }
  results.textContent = visible === 0 ? 'Nenhum produto encontrado.' :
    visible === 1 ? '1 produto encontrado.' : visible + ' produtos encontrados.';
}

search.addEventListener('input', filterProducts);
category.addEventListener('change', filterProducts);
document.querySelectorAll('[data-filter]').forEach(link => {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    search.value = '';
    category.value = link.dataset.filter;
    filterProducts();
    search.focus();
  });
});

filterProducts();
controls.hidden = false;
