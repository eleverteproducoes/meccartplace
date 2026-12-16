const root = document.querySelector('#automatic-price-control');
if (root) {
  const button = root.querySelector('button');
  const status = root.querySelector('[role="status"]');
  let current = null;
  function show(message, tone) {
    status.textContent = message;
    status.dataset.cleanTone = tone;
  }
  async function load(enabled) {
    button.disabled = true;
    root.setAttribute('aria-busy', 'true');
    const write = typeof enabled === 'boolean';
    show(write ? 'Salvando…' : 'Carregando configuração…', 'waiting');
    try {
      const res = await fetch('/admin/automatic-prices', {
        method: write ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin',
        headers: write ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
        body: write ? JSON.stringify({ enabled }) : undefined,
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw Error();
      const result = await res.json();
      if (typeof result.enabled !== 'boolean') throw Error();
      current = result.enabled;
      show(current ? 'Verificação automática ligada' : 'Verificação automática pausada', current ? 'ready' : 'waiting');
      button.textContent = current ? 'Pausar verificação automática' : 'Ligar verificação automática';
    } catch {
      current = null;
      show('Não foi possível confirmar o estado. Consulte de novo antes de mudar.', 'blocked');
      button.textContent = 'Consultar estado';
    } finally {
      root.removeAttribute('aria-busy');
      button.disabled = false;
    }
  }
  button.addEventListener('click', () => load(current === null ? undefined : !current));
  load();
}
