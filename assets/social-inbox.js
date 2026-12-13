(() => {
  const $ = id => document.getElementById('ig-' + id);
  const formats = { IMAGE: 'Foto', VIDEO: 'Vídeo', REELS: 'Reels', CAROUSEL_ALBUM: 'Carrossel' };
  const statuses = { awaiting_review: 'Em revisão', reviewed: 'Liberada para envio', rejected: 'Recusada', sent: 'Envio registrado' };
  const topics = { price:'Preço', link:'Link', delivery:'Entrega', other:'Outros' };
  let assistSettings = null;
  const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
  const formatDate = value => Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : '';
  let media = [];
  let comments = [];
  let activeMedia = '';
  let mediaCursor = '';
  let commentsCursor = '';
  let mediaRequest = 0;
  let commentsRequest = 0;
  let editing = null;
  const mayaPending = new Set();

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function button(text, action) {
    const element = node('button', text, 'btn btn-sm btn-outline-secondary');
    element.type = 'button';
    element.addEventListener('click', action);
    return element;
  }

  async function api(action, params = {}, body) {
    const url = '/admin/social-data?' + new URLSearchParams({ action, ...params });
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { method: 'POST', body: JSON.stringify({ action, ...body }) }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || 'Falha na consulta ao painel.');
    return data;
  }

  function renderMedia() {
    const term = $('media-search').value.trim().toLowerCase();
    const type = $('media-type').value;
    const filtered = media.filter(item => item.caption.toLowerCase().includes(term) && (!type || item.type === type));
    $('media-count').textContent = `${filtered.length} de ${media.length} publicações carregadas`;
    $('media-list').replaceChildren(...filtered.map(item => {
      const row = node('article', '', 'ig-row');
      row.dataset.selected = String(activeMedia === item.id);
      row.append(node('strong', formats[item.type] || 'Publicação'));
      row.append(node('p', item.caption || 'Sem legenda'));
      row.append(node('small', [formatDate(item.date), Number.isInteger(item.count) ? `${item.count} comentários` : ''].filter(Boolean).join(' · ')));
      const actions = node('div', '', 'actions');
      const select = button('Ver comentários', () => {
        loadComments(item.id);
        $('comments-title').focus();
      });
      select.setAttribute('aria-pressed', String(activeMedia === item.id));
      actions.append(select);
      if (item.url) {
        const link = node('a', 'Abrir no Instagram', 'btn btn-sm btn-outline-secondary');
        link.href = item.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        actions.append(link);
      }
      row.append(actions);
      return row;
    }));
  }

  function renderComments() {
    const term = $('comment-search').value.trim().toLowerCase().replace(/^@/, '');
    const status = $('comment-state').value;
    const topic = $('comment-topic').value;
    const filtered = comments.filter(item =>
      (status === 'all' || item.status === status) && (!topic || item.topic === topic) &&
      (item.text.toLowerCase().includes(term) || item.username.toLowerCase().includes(term)));
    $('comment-count').textContent = `${filtered.length} de ${comments.length} comentários carregados`;
    $('comments-list').replaceChildren(...filtered.map(item => {
      const row = node('article', '', 'ig-row');
      row.append(node('strong', item.username ? '@' + item.username : 'Perfil indisponível'));
      row.append(node('p', item.text || 'Sem texto'), node('small', formatDate(item.date)));
      const actions = node('div', '', 'actions');
      if (topics[item.topic]) actions.append(node('span', topics[item.topic], 'badge'));
      if (statuses[item.status]) actions.append(node('span', statuses[item.status], 'badge'));
      if (!item.status || item.status === 'rejected') {
        actions.append(button('Escrever resposta', () => {
          editing = item;
          $('editor-comment').textContent = item.text;
          $('editor-status').textContent = '';
          $('reply').value = '';
          $('editor').showModal();
          $('reply').focus();
        }));
        if (item.text) {
          const draft = button('Pedir rascunho à Maya', () => draftWithMaya(item));
          draft.disabled = mayaPending.has(item.id);
          actions.append(draft);
        }
      } else {
        const link = node('a', 'Ver na fila de revisão', 'btn btn-sm btn-outline-secondary');
        link.href = '/admin/revisoes?id=' + encodeURIComponent('ig-reply-' + item.id) + '#propostas';
        actions.append(link);
      }
      row.append(actions);
      return row;
    }));
  }

  async function draftWithMaya(item) {
    if (mayaPending.has(item.id)) return;
    const selection = commentsRequest;
    mayaPending.add(item.id);
    renderComments();
    window.adminFeedback.set('ig-comments-status', 'A Maya está preparando o rascunho…', 'loading');
    try {
      const result = await api('agent_draft', {}, { account: $('account').value, media: activeMedia, comment: item.id });
      item.status = result.status;
      if (selection === commentsRequest) window.adminFeedback.set('ig-comments-status', 'Rascunho da Maya encaminhado para revisão.', 'success');
      window.dispatchEvent(new Event('social-draft-created'));
    } catch (error) {
      if (selection === commentsRequest) window.adminFeedback.set('ig-comments-status', error.message, 'error');
    } finally {
      mayaPending.delete(item.id);
      if (selection === commentsRequest) renderComments();
    }
  }

  function merge(current, incoming) {
    return [...new Map([...current, ...incoming].map(item => [item.id, item])).values()];
  }

  async function loadMedia(append = false) {
    const version = ++mediaRequest;
    if (!append) {
      commentsRequest++;
      activeMedia = '';
      mediaCursor = '';
      media = [];
      $('thread').hidden = true;
      window.adminFeedback.set('ig-comments-status', 'Selecione uma publicação.');
      renderMedia();
    }
    $('media-more').disabled = true;
    $('media-more').hidden = !mediaCursor;
    window.adminFeedback.set('ig-status', 'Buscando publicações…', 'loading');
    try {
      const data = await api('media', { account: $('account').value, after: mediaCursor });
      if (version !== mediaRequest) return;
      media = merge(media, data.items);
      mediaCursor = data.next;
      window.adminFeedback.set('ig-status', media.length ? '' : 'A Meta não retornou publicações para esta conta.');
      renderMedia();
    } catch (error) {
      if (version === mediaRequest) window.adminFeedback.set('ig-status', error.message);
    } finally {
      if (version === mediaRequest) {
        $('media-more').hidden = !mediaCursor;
        $('media-more').disabled = false;
      }
    }
  }

  async function loadComments(id, append = false) {
    const version = ++commentsRequest;
    activeMedia = id;
    if (!append) {
      comments = [];
      commentsCursor = '';
      $('thread').hidden = true;
      renderMedia();
    }
    $('comments-more').disabled = true;
    window.adminFeedback.set('ig-comments-status', 'Buscando comentários…', 'loading');
    try {
      const data = await api('comments', { account: $('account').value, media: id, after: commentsCursor });
      if (version !== commentsRequest) return;
      comments = merge(comments, data.items);
      commentsCursor = data.next;
      $('thread').hidden = false;
      renderComments();
      window.adminFeedback.set('ig-comments-status', comments.length ? '' : 'Nenhum comentário retornado nesta publicação.');
    } catch (error) {
      if (version === commentsRequest) window.adminFeedback.set('ig-comments-status', error.message);
    } finally {
      if (version === commentsRequest) {
        $('comments-more').hidden = !commentsCursor;
        $('comments-more').disabled = false;
      }
    }
  }

  async function refresh() {
    mediaRequest++;
    commentsRequest++;
    $('refresh').disabled = true;
    $('workspace').hidden = true;
    window.adminFeedback.set('ig-status', 'Consultando contas autorizadas na Meta…', 'loading');
    try {
      const { accounts } = await api('accounts');
      if (!accounts.length) {
        window.adminFeedback.set('ig-status', 'Nenhuma conta profissional encontrada. Vincule o Instagram a uma Página do Facebook e confira o acesso concedido ao app.');
        return;
      }
      const previous = $('account').value;
      $('account').replaceChildren(...accounts.map(item => new Option(item.name || 'Conta Instagram', item.id)));
      if (accounts.some(item => item.id === previous)) $('account').value = previous;
      $('workspace').hidden = false;
      await Promise.all([loadMedia(), loadAssist()]);
    } catch (error) {
      window.adminFeedback.set('ig-status', error.message);
    } finally {
      $('refresh').disabled = false;
    }
  }

  function renderAssist() {
    const matches = assistSettings?.account === $('account').value;
    $('assist-enabled').checked = Boolean(matches && assistSettings.enabled);
    $('assist-destination').value = matches ? assistSettings.destination : 'bio';
    $('assist-scan').disabled = !matches || !assistSettings?.enabled;
    $('assist-status').textContent = !assistSettings ? 'Configuração indisponível.'
      : !assistSettings.enabled ? 'Rascunhos programados desligados.'
      : !matches ? 'Rascunhos programados ativos em outra conta.'
      : [assistSettings.last_run ? dateFormat.format(assistSettings.last_run) : '', assistSettings.last_status].filter(Boolean).join(' · ');
  }

  async function loadAssist() {
    try { assistSettings = (await api('inbox_settings')).settings; }
    catch { assistSettings = null; }
    renderAssist();
  }

  $('assist-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!assistSettings) return;
    const enabled = $('assist-enabled').checked;
    if (!enabled && assistSettings.enabled && assistSettings.account !== $('account').value) {
      $('assist-status').textContent = 'Selecione a conta ativa para desligar os rascunhos.';
      return;
    }
    const fields = $('assist-form').querySelector('fieldset');
    fields.disabled = true;
    try {
      assistSettings = (await api('save_inbox', {}, {
        enabled, account:$('account').value, version:assistSettings.version, destination:$('assist-destination').value,
      })).settings;
      renderAssist();
    } catch (error) { $('assist-status').textContent = error.message; }
    finally { fields.disabled = false; }
  });

  $('assist-scan').addEventListener('click', async () => {
    $('assist-scan').disabled = true;
    try {
      const result = await api('scan_inbox', {}, {});
      if (result.drafted && activeMedia) await loadComments(activeMedia);
      $('assist-status').textContent = result.note;
      if (result.drafted) window.dispatchEvent(new Event('social-draft-created'));
    } catch (error) { $('assist-status').textContent = error.message; }
    finally { $('assist-scan').disabled = !assistSettings?.enabled || $('account').value !== assistSettings.account; }
  });

  $('refresh').addEventListener('click', refresh);
  window.addEventListener('social-connection-changed', refresh);
  $('account').addEventListener('change', () => { renderAssist(); loadMedia(); });
  $('media-more').addEventListener('click', () => loadMedia(true));
  $('comments-more').addEventListener('click', () => loadComments(activeMedia, true));
  $('media-search').addEventListener('input', renderMedia);
  $('media-type').addEventListener('change', renderMedia);
  $('comment-search').addEventListener('input', renderComments);
  $('comment-state').addEventListener('change', renderComments);
  $('comment-topic').addEventListener('change', renderComments);
  $('cancel').addEventListener('click', () => $('editor').close());
  $('editor').addEventListener('cancel', event => { if ($('save').disabled) event.preventDefault(); });
  $('editor-form').addEventListener('submit', async event => {
    event.preventDefault();
    const reply = $('reply').value.trim();
    if (!reply) {
      $('editor-status').textContent = 'Escreva a resposta antes de enviar.';
      return;
    }
    const item = editing;
    $('save').disabled = $('cancel').disabled = true;
    window.adminFeedback.set('ig-editor-status', 'Salvando resposta…', 'loading');
    try {
      const { status } = await api('draft', {}, { account: $('account').value, media: activeMedia, comment: item.id, reply });
      item.status = status;
      $('editor').close();
      renderComments();
      window.adminFeedback.set('ig-editor-status', '');
      window.adminFeedback.set('ig-comments-status', 'Resposta encaminhada para revisão.', 'success');
    } catch (error) {
      window.adminFeedback.set('ig-editor-status', error.message);
    } finally {
      $('save').disabled = $('cancel').disabled = false;
    }
  });
  refresh();
})();
