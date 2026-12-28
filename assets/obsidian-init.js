// Preview-only presentation and legacy navigation. Authentication stays in the middleware.
(() => {
  const preview = location.origin === 'https://feature-control-theme.meccartplace.pages.dev';
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!preview && !local) return;
  document.documentElement.classList.add('obs-theme');
  const destinations = {
    '/admin/vitrine-criativos': ['/admin/criativos', 'previa-vitrine'],
    '/admin/previews-redes': ['/admin/publicacao', 'previa-redes'],
    '/admin/instagram-feed-preview': ['/admin/publicacao', 'previa-instagram'],
  };
  const url = new URL(location.href);
  const target = destinations[url.pathname.replace(/\/$/, '')];
  if (!target || url.searchParams.get('__surface') === '1') return;
  url.pathname = target[0];
  if (url.hash) url.searchParams.set('surfaceAnchor', url.hash.slice(1));
  url.hash = target[1];
  location.replace(url.href);
})();
