(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const labels = { connected: 'Conectado (OAuth)', linked: 'Link salvo', disconnected: 'Não conectado' };

  async function api(opts = {}) {
    const r = await fetch('/admin/social-data', { ...opts, cache: 'no-store' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.error || 'Erro ao salvar conexão.');
    return data;
  }

  function render(data) {
    $('social-callback').textContent = data.callbackUrl;
    const oauthStatus = $('social-oauth-status');
    const metaBtn = $('social-meta-btn');
    if (data.metaConfigured) {
      oauthStatus.textContent = 'Credenciais Meta configuradas · pronto para conectar sua conta.';
      oauthStatus.style.color = 'var(--chart-clicks)';
      metaBtn.classList.remove('disabled');
    } else {
      oauthStatus.textContent = 'Adicione META_APP_ID e META_APP_SECRET nos Secrets da Cloudflare para ativar o login OAuth direto.';
      oauthStatus.style.color = 'var(--muted)';
    }

    const cards = $('social-cards');
    cards.replaceChildren();
    for (const item of data.connections) {
      const card = el('section', 'card panel');
      const head = el('div', 'panel-header');
      const titleBox = el('div');
      titleBox.append(el('h2', '', item.name), el('small', '', item.kind));
      const badge = el('span', 'badge', labels[item.status] || item.status);
      head.append(titleBox, badge);

      const handleInput = el('input', 'form-control');
      handleInput.type = 'text';
      handleInput.placeholder = '@meccartplace';
      handleInput.value = item.handle || '';
      handleInput.setAttribute('aria-label', `Perfil de ${item.name}`);

      const urlInput = el('input', 'form-control');
      urlInput.type = 'url';
      urlInput.placeholder = 'https://...';
      urlInput.value = item.url || '';
      urlInput.setAttribute('aria-label', `Link de ${item.name}`);

      const fields = el('div', 'fields');
      fields.style.margin = '12px 0';
      fields.append(handleInput, urlInput);

      const actions = el('div', 'actions');
      const saveBtn = el('button', 'btn btn-primary', 'Salvar canal');
      saveBtn.type = 'button';
      saveBtn.onclick = () => send({ action: 'save', id: item.id, handle: handleInput.value, url: urlInput.value }, `${item.name} salvo.`);
      actions.append(saveBtn);

      if (item.has_token) {
        const discBtn = el('button', 'btn btn-outline-secondary', 'Desconectar OAuth');
        discBtn.type = 'button';
        discBtn.onclick = () => send({ action: 'disconnect', id: item.id }, `${item.name} desconectado.`);
        actions.append(discBtn);
      }

      card.append(head, fields, actions);
      cards.append(card);
    }
  }

  async function send(payload, msg) {
    $('social-message').textContent = 'Salvando…';
    try {
      const data = await api({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      render(data);
      if (payload.action === "disconnect") window.dispatchEvent(new Event("social-connection-changed"));
      $('social-message').textContent = msg;
    } catch (e) {
      $('social-message').textContent = e.message;
    }
  }

  api().then(render).catch((e) => { $('social-message').textContent = e.message; });
})();
