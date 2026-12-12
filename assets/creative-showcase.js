(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const statusMap = {
    pending_review: ['Em revisão', 'warning'],
    approved: ['Aprovado', 'ok'],
    published: ['Publicado', 'ok'],
    archived: ['Arquivado', 'error'],
  };

  let allCreatives = [];
  const players = new Map();
  let rafId = 0;

  function wrapLines(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawStoryCard(ctx, w, h, c, img) {
    const scale = w / 1080;
    ctx.fillStyle = '#121318';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d6b66b';
    ctx.fillRect(0, 0, w, 16 * scale);

    ctx.fillStyle = '#d6b66b';
    ctx.font = `bold ${Math.round(34 * scale)}px sans-serif`;
    ctx.fillText('MECCARTPLACE', 72 * scale, 120 * scale);

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(90 * scale, 180 * scale, 900 * scale, 880 * scale, 36 * scale);
      ctx.clip();
      ctx.drawImage(img, 90 * scale, 180 * scale, 900 * scale, 880 * scale);
      ctx.restore();
    } else {
      ctx.fillStyle = '#1d2029';
      ctx.fillRect(90 * scale, 180 * scale, 900 * scale, 880 * scale);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(52 * scale)}px sans-serif`;
    let y = 1170 * scale;
    for (const ln of wrapLines(ctx, c.story_headline || c.title, 920 * scale).slice(0, 3)) {
      ctx.fillText(ln, 80 * scale, y);
      y += 66 * scale;
    }

    if (c.price_label) {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(80 * scale, y + 14 * scale, 360 * scale, 80 * scale, 40 * scale);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(38 * scale)}px sans-serif`;
      ctx.fillText(c.price_label, 118 * scale, y + 66 * scale);
    }

    ctx.fillStyle = '#d6b66b';
    ctx.beginPath();
    ctx.roundRect(80 * scale, 1520 * scale, 920 * scale, 108 * scale, 24 * scale);
    ctx.fill();
    ctx.fillStyle = '#171719';
    ctx.font = `bold ${Math.round(36 * scale)}px sans-serif`;
    ctx.fillText(String(c.story_cta || 'Confira a oferta na vitrine').slice(0, 34), 118 * scale, 1588 * scale);

    ctx.fillStyle = '#a1a7b3';
    ctx.font = `${Math.round(24 * scale)}px sans-serif`;
    ctx.fillText(`Divulgação de link de afiliado · /?mc_campaign=${c.campaign_id}`, 80 * scale, 1740 * scale);
  }

  function drawReelCard(ctx, w, h, c, img, elapsedMs) {
    const scale = w / 720;
    const durSec = Number(c.reelScript?.durationSeconds || 15);
    const totalMs = durSec * 1000;
    const scenes = c.reelScript?.scenes?.length
      ? c.reelScript.scenes
      : [{ screenText: c.story_headline || c.title, voice: c.story_cta || 'Confira na vitrine' }];
    const idx = Math.min(scenes.length - 1, Math.floor(((elapsedMs % totalMs) / totalMs) * scenes.length));
    const sc = scenes[idx];
    const zoom = 1 + ((elapsedMs % 5000) / 5000) * 0.08;

    ctx.fillStyle = '#121318';
    ctx.fillRect(0, 0, w, h);

    if (img) {
      ctx.save();
      ctx.translate(360 * scale, 450 * scale);
      ctx.scale(zoom, zoom);
      ctx.drawImage(img, -270 * scale, -270 * scale, 540 * scale, 540 * scale);
      ctx.restore();
    } else {
      ctx.fillStyle = '#1d2029';
      ctx.fillRect(90 * scale, 180 * scale, 540 * scale, 540 * scale);
    }

    ctx.fillStyle = 'rgba(18,19,24,0.84)';
    ctx.beginPath();
    ctx.roundRect(36 * scale, 790 * scale, 648 * scale, 250 * scale, 20 * scale);
    ctx.fill();

    ctx.fillStyle = '#d6b66b';
    ctx.font = `bold ${Math.round(22 * scale)}px sans-serif`;
    ctx.fillText(`MECCARTPLACE · ${durSec}s · CENA ${idx + 1}/${scenes.length}`, 64 * scale, 838 * scale);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(32 * scale)}px sans-serif`;
    let ty = 890 * scale;
    for (const ln of wrapLines(ctx, sc.screenText || c.story_headline || c.title, 590 * scale).slice(0, 2)) {
      ctx.fillText(ln, 64 * scale, ty);
      ty += 40 * scale;
    }

    if (sc.voice) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `${Math.round(20 * scale)}px sans-serif`;
      ctx.fillText(String(sc.voice).slice(0, 48), 64 * scale, ty + 8 * scale);
    }

    if (c.price_label) {
      ctx.fillStyle = '#10b981';
      ctx.font = `bold ${Math.round(26 * scale)}px sans-serif`;
      ctx.fillText(c.price_label, 64 * scale, 1018 * scale);
    }

    // Progress bar at bottom
    const pct = Math.min(1, (elapsedMs % totalMs) / totalMs);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(40 * scale, 1236 * scale, 640 * scale, 8 * scale);
    ctx.fillStyle = '#d6b66b';
    ctx.fillRect(40 * scale, 1236 * scale, 640 * scale * pct, 8 * scale);
  }

  function tickAnimations(ts) {
    let anyPlaying = false;
    const mode = $('vit-view-mode').value;
    for (const p of players.values()) {
      if (!p.playing) continue;
      anyPlaying = true;
      const dt = p.lastTs ? ts - p.lastTs : 16;
      p.lastTs = ts;
      p.elapsedMs += dt;
      const ctx = p.canvas.getContext('2d');
      if (mode === 'story') {
        drawStoryCard(ctx, p.canvas.width, p.canvas.height, p.creative, p.img);
      } else {
        drawReelCard(ctx, p.canvas.width, p.canvas.height, p.creative, p.img, p.elapsedMs);
      }
    }
    if (anyPlaying) {
      rafId = requestAnimationFrame(tickAnimations);
    } else {
      rafId = 0;
    }
  }

  function ensureLoop() {
    if (!rafId) rafId = requestAnimationFrame(tickAnimations);
  }

  function renderGrid() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    players.clear();

    const grid = $('vit-grid');
    grid.replaceChildren();

    const mode = $('vit-view-mode').value;
    const stFilter = $('vit-filter-status').value;
    const trFilter = $('vit-filter-trigger').value;

    const filtered = allCreatives.filter((c) => {
      if (stFilter && c.status !== stFilter) return false;
      if (trFilter && c.reelScript?.triggerType !== trFilter) return false;
      return true;
    });

    if (!filtered.length) {
      grid.append(el('p', 'hint', 'Nenhum criativo encontrado para esse filtro. Solicite um novo à Maya em "Estúdio da Maya".'));
      return;
    }

    for (const c of filtered) {
      const card = el('article', 'vit-card');
      const phone = el('div', 'vit-phone');
      const canvas = el('canvas', 'vit-canvas');
      canvas.width = 270;
      canvas.height = 480;

      const durSec = Number(c.reelScript?.durationSeconds || 15);
      const topOverlay = el('div', 'vit-overlay-top');
      topOverlay.append(
        el('span', 'vit-pill', mode === 'story' ? 'Story 9:16' : `Reel ${durSec}s`),
        ...(c.reelScript?.triggerLabel ? [el('span', 'vit-pill', c.reelScript.triggerLabel)] : [])
      );

      const playBtn = el('button', 'vit-play-btn', '▶ Play');
      playBtn.type = 'button';
      playBtn.style.display = mode === 'reel' ? 'inline-block' : 'none';

      const stateObj = { creative: c, canvas, img: null, playing: false, elapsedMs: 0, lastTs: 0, playBtn };
      players.set(c.id, stateObj);

      const redraw = () => {
        const ctx = canvas.getContext('2d');
        if (mode === 'story') drawStoryCard(ctx, canvas.width, canvas.height, c, stateObj.img);
        else drawReelCard(ctx, canvas.width, canvas.height, c, stateObj.img, stateObj.elapsedMs);
      };

      if (c.image_url) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          stateObj.img = img;
          redraw();
        };
        img.onerror = redraw;
        img.src = c.image_url;
      } else {
        redraw();
      }

      playBtn.onclick = () => {
        stateObj.playing = !stateObj.playing;
        stateObj.lastTs = performance.now();
        playBtn.textContent = stateObj.playing ? '⏸ Pausar' : '▶ Play';
        if (stateObj.playing) ensureLoop();
      };

      phone.append(canvas, topOverlay, playBtn);

      const meta = el('div', 'vit-meta');
      const [stLabel, stKind] = statusMap[c.status] || ['Em revisão', 'warning'];
      const st = el('span', 'feed-status', stLabel);
      st.dataset.status = stKind;
      meta.append(st, el('span', 'council-badge', `${durSec}s`));
      if (c.price_label) meta.append(el('span', 'council-badge', c.price_label));

      const title = el('h3', 'vit-title', c.title);
      const hook = el('p', 'vit-hook', c.reelScript?.triggerHook ? `Gatilho: "${c.reelScript.triggerHook}"` : c.story_headline);

      const actions = el('div', 'vit-actions');
      const editLink = el('a', 'btn btn-primary', 'Editar & Publicar');
      editLink.href = `/admin/publicacao?creative=${encodeURIComponent(c.id)}`;

      const appBtn = el('button', 'btn btn-outline-primary', c.status === 'approved' ? 'Marcar publicado' : 'Aprovar');
      appBtn.type = 'button';
      appBtn.disabled = c.status === 'published';
      appBtn.onclick = () => updateStatus(c.id, c.status === 'approved' ? 'published' : 'approved');

      actions.append(editLink, appBtn);
      card.append(phone, meta, title, hook, actions);
      grid.append(card);
    }
  }

  async function updateStatus(id, status) {
    try {
      const r = await fetch('/admin/team-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'creative_status', id, status }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Falha ao atualizar status.');
      allCreatives = data.creatives || [];
      renderGrid();
      $('vit-status').textContent = 'Status atualizado na vitrine!';
    } catch (e) {
      $('vit-status').textContent = e.message;
    }
  }

  async function load() {
    try {
      const r = await fetch('/admin/team-data', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Erro ao carregar vitrine.');
      allCreatives = data.creatives || [];
      renderGrid();
    } catch (e) {
      $('vit-status').textContent = e.message;
    }
  }

  $('vit-view-mode').onchange = renderGrid;
  $('vit-filter-status').onchange = renderGrid;
  $('vit-filter-trigger').onchange = renderGrid;

  $('vit-play-all').onclick = () => {
    if ($('vit-view-mode').value !== 'reel') {
      $('vit-view-mode').value = 'reel';
      renderGrid();
    }
    const now = performance.now();
    for (const p of players.values()) {
      p.playing = true;
      p.lastTs = now;
      p.playBtn.textContent = '⏸ Pausar';
    }
    ensureLoop();
  };

  $('vit-stop-all').onclick = () => {
    for (const p of players.values()) {
      p.playing = false;
      p.playBtn.textContent = '▶ Play';
    }
  };

  load();
})();
