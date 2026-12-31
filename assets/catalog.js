(() => {
  const controls = document.querySelector('.catalog-controls');
  const search = document.getElementById('catalog-search');
  const category = document.getElementById('catalog-category');
  const sort = document.getElementById('catalog-sort');
  const results = document.getElementById('catalog-results');
  const savedButton = document.getElementById('catalog-saved');
  const reset = document.getElementById('catalog-reset');
  const empty = document.getElementById('catalog-empty');
  const grid = document.getElementById('novidades');
  if (![controls, search, category, sort, results, savedButton, reset, empty, grid].every(Boolean)) return;
  const cards = Array.from(grid.querySelectorAll('[data-product]'));
  const storageKey = 'meccartplace:saved:v1';
  let saved = new Set();
  let onlySaved = false;
  let storageAvailable = true;
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(raw)) saved = new Set(raw.filter(id => typeof id === 'string' && id.length <= 100).slice(0, 1000));
  } catch { storageAvailable = false; }
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
  const title = card => card.querySelector('h3')?.textContent || '';
  const chips = Array.from(document.querySelectorAll('[data-filter]'));
  const shortcuts = Array.from(document.querySelectorAll('[data-catalog-action]'));
  function render() {
    const words = normalize(search.value).split(/\s+/);
    const ordered = cards.slice();
    if (sort.value === 'az' || sort.value === 'za') ordered.sort((a, b) => (sort.value === 'az' ? 1 : -1) * collator.compare(title(a), title(b)));
    let visible = 0;
    for (const card of ordered) {
      const text = normalize([...card.querySelectorAll('.product-info > :not(.buy-verdict):not(.pa-trigger)')].map(el=>el.textContent).join(' '));
      card.hidden = (category.value && card.dataset.category !== category.value) || (onlySaved && !saved.has(card.dataset.product)) || !words.every(word => text.includes(word));
      if (!card.hidden) visible++;
      const button = card.querySelector('.save-product');
      if (button) {
        const active = saved.has(card.dataset.product);
        button.textContent = active ? '♥' : '♡';
        button.setAttribute('aria-pressed', String(active));
        button.setAttribute('aria-label', (active ? 'Remover dos salvos: ' : 'Salvar: ') + title(card));
      }
    }
    const current = Array.from(grid.querySelectorAll('[data-product]'));
    if (ordered.some((card,i) => card !== current[i])) for (const card of ordered) grid.append(card);
    const count = cards.filter(card => saved.has(card.dataset.product)).length;
    savedButton.textContent = 'Salvos (' + count + ')';
    savedButton.setAttribute('aria-pressed', String(onlySaved));
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(!onlySaved && chip.dataset.filter === category.value)));
    shortcuts.filter(el => el.dataset.catalogAction === 'saved').forEach(el => el.setAttribute('aria-pressed', String(onlySaved)));
    results.textContent = (visible === 1 ? '1 produto encontrado.' : visible + ' produtos encontrados.') + (storageAvailable ? '' : ' Os salvos ficam apenas nesta sessão.');
    empty.hidden = visible > 0;
  }
  for (const card of cards) {
    const official=card.querySelector('.product-image > img[data-editorial-fallback]');
    if(official){
      const restore=()=>{
        const fallback=official.getAttribute('data-editorial-fallback');
        if(!fallback)return;
        official.removeAttribute('data-editorial-fallback');
        official.alt=official.getAttribute('data-fallback-alt')||'Imagem ilustrativa';
        official.removeAttribute('data-fallback-alt');
        const label=card.querySelector('.image-note');if(label)label.textContent='Ilustração por IA';
        official.src=fallback;
      };
      official.addEventListener('error',restore,{once:true});
      if(official.complete&&!official.naturalWidth)restore();
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'save-product';
    button.addEventListener('click', () => {
      const id = card.dataset.product;
      if (saved.has(id)) saved.delete(id); else saved.add(id);
      try { localStorage.setItem(storageKey, JSON.stringify([...saved])); } catch { storageAvailable = false; }
      render();
    });
    card.append(button);
  }
  search.addEventListener('input', render);
  category.addEventListener('change', render);
  sort.addEventListener('change', render);
  savedButton.addEventListener('click', () => { onlySaved = !onlySaved; render(); });
  reset.addEventListener('click', () => { search.value = ''; category.value = ''; sort.value = 'featured'; onlySaved = false; render(); search.focus(); });
  chips.forEach(link => {
   link.addEventListener('keydown', event => { if (event.key === ' ') { event.preventDefault(); link.click(); } });
   link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    search.value = ''; category.value = link.dataset.filter; onlySaved = false;
    render(); grid.scrollIntoView({block:'start'});
   });
  });
  shortcuts.forEach(el => el.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const action = el.dataset.catalogAction;
    if (action === 'search') { search.focus(); search.scrollIntoView({block:'center'}); return; }
    if (action !== 'saved' && action !== 'offers') return;
    search.value = ''; category.value = ''; sort.value = 'featured'; onlySaved = action === 'saved';
    render(); grid.scrollIntoView({block:'start'});
  }));
  grid.querySelectorAll('.product-thumb').forEach(btn => btn.addEventListener('click', () => {
    const box = btn.closest('.product-image');
    const mainImg = box?.querySelector(':scope > img');
    if (!mainImg || !btn.dataset.src) return;
    mainImg.src = btn.dataset.src;
    box.querySelectorAll('.product-thumb').forEach(b => { b.classList.toggle('is-active', b === btn); b.setAttribute('aria-pressed', String(b === btn)); });
  }));
  // Teste A/B na Vitrine (foto principal quando há 2+ fotos)
  let abVariant = 'A';
  try {
    abVariant = sessionStorage.getItem('mc_ab_variant') || (Math.random() < 0.5 ? 'A' : 'B');
    sessionStorage.setItem('mc_ab_variant', abVariant);
  } catch {}
  for (const card of cards) {
    const thumbs = card.querySelectorAll('.product-thumb');
    if (abVariant === 'B' && thumbs.length > 1) {
      const mainImg = card.querySelector('.product-image > img');
      const altSrc = thumbs[1]?.dataset?.src;
      if (mainImg && altSrc) {
        mainImg.src = altSrc;
        thumbs.forEach((b, idx) => { b.classList.toggle('is-active', idx === 1); b.setAttribute('aria-pressed', String(idx === 1)); });
      }
    }
  }
  render(); controls.hidden = false;
  // Cross-page shortcuts from the editorial guide; keep local saved state.
  if (location.hash === '#catalog-salvos') {
    onlySaved = true; render(); grid.scrollIntoView({block:'start'});
  } else if (location.hash === '#catalog-busca') {
    search.focus(); search.scrollIntoView({block:'center'});
  }
})();
