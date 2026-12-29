import { drawMayaFrame, loadMayaImages } from './maya-video-render.js';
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
    const accent = c.reelScript?.accentColor || '#d6b66b';
    const scenes = c.reelScript?.scenes?.length
      ? c.reelScript.scenes
      : [{ screenText: c.story_headline || c.title, voice: c.story_cta || 'Confira na vitrine' }];
    const tNorm = (elapsedMs % totalMs) / totalMs;
    const rawIdx = tNorm * scenes.length;
    const idx = Math.min(scenes.length - 1, Math.floor(rawIdx));
    const sceneP = Math.min(1, Math.max(0, rawIdx - idx));
    const ease = 1 - Math.pow(1 - sceneP, 3);
    const sc = scenes[idx];

    ctx.fillStyle = '#0e1015';
    ctx.fillRect(0, 0, w, h);

    if (img) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.translate(w / 2, h / 2);
      ctx.scale(1.65, 1.65);
      ctx.drawImage(img, -w / 2, -w / 2, w, w);
      ctx.restore();
    }

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(12,14,19,0.72)');
    grad.addColorStop(0.5, 'rgba(12,14,19,0.35)');
    grad.addColorStop(1, 'rgba(12,14,19,0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const glowX = w * (0.5 + 0.25 * Math.sin(elapsedMs / 1400));
    const glowY = h * (0.34 + 0.08 * Math.cos(elapsedMs / 1100));
    const rad = ctx.createRadialGradient(glowX, glowY, 10 * scale, glowX, glowY, 340 * scale);
    rad.addColorStop(0, accent + '44');
    rad.addColorStop(1, 'transparent');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Segmented top bars
    const barGap = 8 * scale;
    const barW = (w - 64 * scale - barGap * (scenes.length - 1)) / scenes.length;
    for (let i = 0; i < scenes.length; i++) {
      const bx = 32 * scale + i * (barW + barGap);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.roundRect(bx, 22 * scale, barW, 6 * scale, 3 * scale);
      ctx.fill();
      const fillRatio = i < idx ? 1 : i === idx ? sceneP : 0;
      if (fillRatio > 0) {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(bx, 22 * scale, barW * fillRatio, 6 * scale, 3 * scale);
        ctx.fill();
      }
    }

    const motions = ['zoom_out', 'pan_right', 'zoom_in', 'pan_left'];
    const motion = sc.motion || motions[idx % motions.length];
    let imgScale = 1 + ease * 0.1;
    let panX = 0;
    let panY = Math.sin(elapsedMs / 650) * 6 * scale;
    if (motion === 'zoom_out') imgScale = 1.16 - ease * 0.12;
    else if (motion === 'pan_left') panX = (0.5 - ease) * 26 * scale;
    else if (motion === 'pan_right') panX = (ease - 0.5) * 26 * scale;

    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(70 * scale, 150 * scale, 580 * scale, 580 * scale, 34 * scale);
      ctx.clip();
      ctx.translate(360 * scale + panX, 440 * scale + panY);
      ctx.scale(imgScale, imgScale);
      ctx.drawImage(img, -290 * scale, -290 * scale, 580 * scale, 580 * scale);
      ctx.restore();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.roundRect(70 * scale, 150 * scale, 580 * scale, 580 * scale, 34 * scale);
      ctx.stroke();
    }

    const enterP = Math.min(1, sceneP * 4.2);
    const slideY = (1 - enterP) * 24 * scale;

    ctx.save();
    ctx.globalAlpha = enterP;
    ctx.fillStyle = 'rgba(16,18,24,0.86)';
    ctx.beginPath();
    ctx.roundRect(36 * scale, 770 * scale + slideY, 648 * scale, 275 * scale, 24 * scale);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(62 * scale, 796 * scale + slideY, 240 * scale, 34 * scale, 17 * scale);
    ctx.fill();
    ctx.fillStyle = '#14151a';
    ctx.font = `bold ${Math.round(18 * scale)}px sans-serif`;
    ctx.fillText(`MECCARTPLACE · ${durSec}s`, 78 * scale, 819 * scale + slideY);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(33 * scale)}px sans-serif`;
    let ty = 874 * scale + slideY;
    for (const ln of wrapLines(ctx, sc.screenText || c.story_headline || c.title, 590 * scale).slice(0, 2)) {
      ctx.fillText(ln, 62 * scale, ty);
      ty += 42 * scale;
    }

    if (sc.voice) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `${Math.round(21 * scale)}px sans-serif`;
      ctx.fillText(String(sc.voice).slice(0, 48), 62 * scale, ty + 6 * scale);
    }

    if (c.price_label) {
      const pop = 0.85 + 0.15 * Math.min(1, sceneP * 5);
      ctx.save();
      ctx.translate(62 * scale, 982 * scale + slideY);
      ctx.scale(pop, pop);
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(0, 0, 220 * scale, 46 * scale, 23 * scale);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(25 * scale)}px sans-serif`;
      ctx.fillText(c.price_label, 20 * scale, 31 * scale);
      ctx.restore();
    }

    if (idx === scenes.length - 1) {
      const pulse = 1 + 0.03 * Math.sin(elapsedMs / 180);
      ctx.save();
      ctx.translate(360 * scale, 1118 * scale);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(-270 * scale, -32 * scale, 540 * scale, 64 * scale, 32 * scale);
      ctx.fill();
      ctx.fillStyle = '#14151a';
      ctx.font = `bold ${Math.round(25 * scale)}px sans-serif`;
      ctx.fillText(String(c.story_cta || 'Confira na vitrine ↗').slice(0, 34), -220 * scale, 8 * scale);
      ctx.restore();
    }
    ctx.restore();
  }

  function renderPlayer(p, mode) {
    const ctx = p.canvas.getContext('2d');
    const creative = p.creative;
    if (creative.reelScript?.videoPlan) {
      const plan = creative.reelScript.videoPlan;
      drawMayaFrame(ctx, plan, { name:creative.title.replace(/^Vídeo 9:16 · /, ''), priceLabel:Date.now() < plan.priceDeadline ? creative.price_label : '' },
        p.mayaImages, mode === 'story' ? 0 : p.elapsedMs % (plan.durationSeconds * 1000),
        matchMedia('(prefers-reduced-motion: reduce)').matches);
    } else if (mode === 'story') drawStoryCard(ctx, p.canvas.width, p.canvas.height, creative, p.img);
    else drawReelCard(ctx, p.canvas.width, p.canvas.height, creative, p.img, p.elapsedMs);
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
      renderPlayer(p, mode);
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

  function renderGrid({ selection } = {}) {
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

    const picker = $('vit-entry');
    const active = selection ?? picker.value;
    const ids = filtered.map(creative => creative.id);
    picker.replaceChildren(new Option('Todos os criativos', '*'),
      ...filtered.map(creative => new Option(creative.title, creative.id)));
    picker.value = active === '*' || ids.includes(active) ? active : ids[0] || '*';
    picker.disabled = !filtered.length;
    const selected = picker.value === '*' ? filtered : filtered.filter(creative => creative.id === picker.value);
    grid.classList.toggle('vit-grid-single', selected.length === 1);

    if (!filtered.length) {
      const empty = el('div', 'admin-empty');
      if (allCreatives.length) {
        const clear = el('button', 'btn btn-outline-primary', 'Limpar filtros');
        clear.type = 'button';
        clear.onclick = () => {
          $('vit-filter-status').value = '';
          $('vit-filter-trigger').value = '';
          renderGrid();
        };
        empty.append(el('p', '', 'Nenhum criativo corresponde aos filtros.'), clear);
      } else {
        const studio = el('a', 'btn btn-outline-primary', 'Abrir Estúdio da Maya');
        studio.href = '/admin/criativos';
        empty.append(el('p', '', 'Nenhum criativo disponível.'), studio);
      }
      grid.append(empty);
      return;
    }

    for (const c of selected) {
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

      const stateObj = { creative: c, canvas, img: null, mayaImages: new Map(), playing: false, elapsedMs: 0, lastTs: 0, playBtn };
      players.set(c.id, stateObj);

      const redraw = () => renderPlayer(stateObj, mode);
      if (c.reelScript?.videoPlan) {
        redraw();
        loadMayaImages(c.reelScript.videoPlan.scenes.map(scene => scene.image))
          .then(loaded => { stateObj.mayaImages = loaded; redraw(); }).catch(redraw);
      } else if (c.image_url) {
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
      const editLink = el('a', 'btn btn-primary', 'Editar e simular');
      editLink.href = c.reelScript?.videoPlan ? `/admin/criativos?video=${encodeURIComponent(c.id)}#editor-video` : `/admin/publicacao?creative=${encodeURIComponent(c.id)}`;

      const preview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
      const needsHuman=preview&&c.status==='approved'&&c.humanReceipt!==true;
      const appBtn = el('button', 'btn btn-outline-primary', needsHuman?'Reaprovar versão exata':c.status === 'approved' ? (preview?'Sala de Publicação':'Marcar publicado') : 'Aprovar');
      appBtn.type = 'button';
      appBtn.disabled = ['published', 'archived'].includes(c.status);
      appBtn.onclick = () => {
        if(preview&&c.status==='approved'&&!needsHuman){location.href='/admin/publicacao?creative='+encodeURIComponent(c.id)+'&versao='+encodeURIComponent(c.updated_at)+'#editar-criativo';return;}
        if(preview&&!confirm('Aprovar esta versão de “'+c.title+'”? Nenhum envio será feito.'))return;
        updateStatus(c.id, c.updated_at, c.status === 'approved'&&!needsHuman ? 'published' : 'approved');
      };

      actions.append(editLink, appBtn);
      card.append(phone,meta,title,hook);if(needsHuman)card.append(el('p','hint','Aprovação antiga sem recibo vigente. Reconfirme antes de exportar.'));card.append(actions);
      grid.append(card);
    }
  }

  async function updateStatus(id, version, status) {
    window.adminFeedback.set('vit-status', 'Atualizando revisão…', 'loading');
    try {
      const r = await fetch('/admin/team-data?scope=creatives', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'creative_status', id, version, status,...(location.origin==='https://feature-control-theme.meccartplace.pages.dev'?{confirmed:true}:{}) }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Falha ao atualizar status.');
      allCreatives = data.creatives || [];
      renderGrid();
      window.adminFeedback.set('vit-status', status === 'approved' ? 'Criativo aprovado.' : 'Publicação manual registrada.', 'success');
    } catch (e) {
      window.adminFeedback.set('vit-status', e.message, 'error');
    }
  }

  async function load() {
    window.adminFeedback.set('vit-status', 'Buscando a vitrine de criativos…', 'loading');
    const clearSkeleton = window.adminFeedback.skeleton('vit-grid');
    try {
      const r = await fetch('/admin/team-data?scope=creatives', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Erro ao carregar vitrine.');
      allCreatives = data.creatives || [];
      renderGrid();
      window.adminFeedback.set('vit-status', '');
    } catch (e) {
      window.adminFeedback.set('vit-status', e.message);
    } finally {
      clearSkeleton();
    }
  }

  $('vit-view-mode').onchange = renderGrid;
  $('vit-filter-status').onchange = renderGrid;
  $('vit-filter-trigger').onchange = renderGrid;
  $('vit-entry').onchange = renderGrid;

  $('vit-play-all').onclick = () => {
    if ($('vit-view-mode').value !== 'reel' || $('vit-entry').value !== '*') {
      $('vit-view-mode').value = 'reel';
      renderGrid({ selection: '*' });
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
