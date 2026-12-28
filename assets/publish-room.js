(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  let state = {
    creatives: [],
    catalog: [],
    currentCreativeId: '',
    currentVersion: 0,
    originalScenes: [],
    currentProductId: '',
    previewTab: 'story',
    loadedImg: null,
    loadedImgUrl: '',
    galleryImgs: [],
    accentColor: '#d6b66b',
    reelPlaying: false,
    reelElapsedMs: 0,
    reelLastTs: 0,
    rafId: 0,
  };

  function getFormCreative() {
    const showPrice = $('pub-show-price').checked;
    const priceLabel = showPrice ? $('pub-price').value.trim() : '';
    return {
      id: state.currentCreativeId,
      version: state.currentVersion,
      accentColor: state.accentColor,
      productId: state.currentProductId,
      title: $('pub-title').value.trim() || 'Criativo Story/Reel',
      campaignId: $('pub-campaign').value.trim() || 'story-preview',
      format: state.previewTab === 'reel' ? 'reel' : 'both',
      durationSeconds: Number($('pub-duration')?.value || 15),
      triggerType: $('pub-trigger')?.value || 'custo_beneficio',
      storyHeadline: $('pub-headline').value.trim() || $('pub-title').value.trim() || 'Oferta em destaque',
      storyCta: $('pub-cta').value.trim() || 'Confira a oferta na vitrine',
      priceLabel,
      imageUrl: $('pub-image-url').value.trim(),
      caption: $('pub-caption').value.trim(),
      target: $('pub-target').value,
      scenes: [
        { ...state.originalScenes[0], time: $('pub-s1-time').value.trim() || '0–5s', screenText: $('pub-s1-text').value.trim(), voice: $('pub-s1-voice').value.trim() },
        { ...state.originalScenes[1], time: $('pub-s2-time').value.trim() || '5–10s', screenText: $('pub-s2-text').value.trim(), voice: $('pub-s2-voice').value.trim() },
        { ...state.originalScenes[2], time: $('pub-s3-time').value.trim() || '10–15s', screenText: $('pub-s3-text').value.trim(), voice: $('pub-s3-voice').value.trim() },
        ...state.originalScenes.slice(3),
      ],
    };
  }

  function ensureImage(url) {
    if (state.loadedImgUrl === url) return;
    state.loadedImgUrl = url;
    state.loadedImg = null;
    if (!url) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (state.loadedImgUrl === url) {
        state.loadedImg = img;
        drawPreview();
      }
    };
    img.onerror = () => {
      if (state.loadedImgUrl === url) {
        state.loadedImg = null;
        drawPreview();
      }
    };
    img.src = url;
  }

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

  function drawStoryOnCanvas(ctx, w, h, c, image = state.loadedImg) {
    const scale = w / 1080;
    ctx.fillStyle = '#121318';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d6b66b';
    ctx.fillRect(0, 0, w, 16 * scale);

    ctx.fillStyle = '#d6b66b';
    ctx.font = `bold ${Math.round(34 * scale)}px sans-serif`;
    ctx.fillText('MECCARTPLACE', 72 * scale, 130 * scale);

    if (image) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(90 * scale, 190 * scale, 900 * scale, 880 * scale, 36 * scale);
      ctx.clip();
      ctx.drawImage(image, 90 * scale, 190 * scale, 900 * scale, 880 * scale);
      ctx.restore();
    } else {
      ctx.fillStyle = '#1d2029';
      ctx.beginPath();
      ctx.roundRect(90 * scale, 190 * scale, 900 * scale, 880 * scale, 36 * scale);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.font = `${Math.round(28 * scale)}px sans-serif`;
      ctx.fillText('Pré-visualização da imagem', 340 * scale, 630 * scale);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(54 * scale)}px sans-serif`;
    const lines = wrapLines(ctx, c.storyHeadline, 920 * scale).slice(0, 3);
    let y = 1175 * scale;
    for (const ln of lines) {
      ctx.fillText(ln, 80 * scale, y);
      y += 68 * scale;
    }

    if (c.priceLabel) {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(80 * scale, y + 18 * scale, 360 * scale, 82 * scale, 41 * scale);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(40 * scale)}px sans-serif`;
      ctx.fillText(c.priceLabel, 118 * scale, y + 73 * scale);
    }

    ctx.fillStyle = '#d6b66b';
    ctx.beginPath();
    ctx.roundRect(80 * scale, 1520 * scale, 920 * scale, 108 * scale, 24 * scale);
    ctx.fill();
    ctx.fillStyle = '#171719';
    ctx.font = `bold ${Math.round(36 * scale)}px sans-serif`;
    ctx.fillText(c.storyCta.slice(0, 36), 118 * scale, 1588 * scale);

    ctx.fillStyle = '#a1a7b3';
    ctx.font = `${Math.round(25 * scale)}px sans-serif`;
    ctx.fillText(`Link da campanha: /?mc_campaign=${c.campaignId}`, 80 * scale, 1720 * scale);
    ctx.fillText('Divulgação de link de afiliado · MECCARTPLACE', 80 * scale, 1770 * scale);
  }

  function drawReelFrame(ctx, w, h, c, elapsedMs, pool = state.galleryImgs.length ? state.galleryImgs : [state.loadedImg]) {
    const scale = w / 720;
    const totalMs = (c.durationSeconds || 15) * 1000;
    const accent = c.accentColor || '#d6b66b';
    const scenes = c.scenes.filter((sc) => sc.screenText || sc.voice);
    const activeList = scenes.length ? scenes : [{ screenText: c.storyHeadline, voice: c.storyCta }];
    const tNorm = (elapsedMs % totalMs) / totalMs;
    const rawIdx = tNorm * activeList.length;
    const idx = Math.min(activeList.length - 1, Math.floor(rawIdx));
    const sceneP = Math.min(1, Math.max(0, rawIdx - idx));
    const ease = 1 - Math.pow(1 - sceneP, 3);
    const sc = activeList[idx];

    const sceneImg = pool.length ? pool[idx % pool.length] : null;

    // 1. Dynamic dark gradient + ambient backdrop
    ctx.fillStyle = '#0e1015';
    ctx.fillRect(0, 0, w, h);

    if (sceneImg) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.translate(w / 2, h / 2);
      ctx.scale(1.65, 1.65);
      ctx.drawImage(sceneImg, -w / 2, -w / 2, w, w);
      ctx.restore();
    }

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(12,14,19,0.72)');
    grad.addColorStop(0.5, 'rgba(12,14,19,0.35)');
    grad.addColorStop(1, 'rgba(12,14,19,0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Moving accent glow
    const glowX = w * (0.5 + 0.25 * Math.sin(elapsedMs / 1400));
    const glowY = h * (0.34 + 0.08 * Math.cos(elapsedMs / 1100));
    const rad = ctx.createRadialGradient(glowX, glowY, 10 * scale, glowX, glowY, 340 * scale);
    rad.addColorStop(0, accent + '44');
    rad.addColorStop(1, 'transparent');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // 2. Top segmented progress bars
    const barGap = 8 * scale;
    const barW = (w - 64 * scale - barGap * (activeList.length - 1)) / activeList.length;
    for (let i = 0; i < activeList.length; i++) {
      const bx = 32 * scale + i * (barW + barGap);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.roundRect(bx, 24 * scale, barW, 6 * scale, 3 * scale);
      ctx.fill();
      const fillRatio = i < idx ? 1 : i === idx ? sceneP : 0;
      if (fillRatio > 0) {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(bx, 24 * scale, barW * fillRatio, 6 * scale, 3 * scale);
        ctx.fill();
      }
    }

    // 3. Dynamic product card with per-scene motion
    const motions = ['zoom_out', 'pan_right', 'zoom_in', 'pan_left'];
    const motion = sc.motion || motions[idx % motions.length];
    let imgScale = 1 + ease * 0.1;
    let panX = 0;
    let panY = Math.sin(elapsedMs / 650) * 6 * scale;
    if (motion === 'zoom_out') imgScale = 1.16 - ease * 0.12;
    else if (motion === 'pan_left') panX = (0.5 - ease) * 28 * scale;
    else if (motion === 'pan_right') panX = (ease - 0.5) * 28 * scale;

    if (sceneImg) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(70 * scale, 150 * scale, 580 * scale, 580 * scale, 34 * scale);
      ctx.clip();
      ctx.translate(360 * scale + panX, 440 * scale + panY);
      ctx.scale(imgScale, imgScale);
      ctx.drawImage(sceneImg, -290 * scale, -290 * scale, 580 * scale, 580 * scale);
      ctx.restore();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.roundRect(70 * scale, 150 * scale, 580 * scale, 580 * scale, 34 * scale);
      ctx.stroke();
    }

    // 4. Slide-up & fade-in animated caption card
    const enterP = Math.min(1, sceneP * 4.2);
    const slideY = (1 - enterP) * 26 * scale;

    ctx.save();
    ctx.globalAlpha = enterP;
    ctx.fillStyle = 'rgba(16,18,24,0.86)';
    ctx.beginPath();
    ctx.roundRect(36 * scale, 770 * scale + slideY, 648 * scale, 275 * scale, 24 * scale);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5 * scale;
    ctx.stroke();

    // Trigger/Scene pill
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(62 * scale, 796 * scale + slideY, 240 * scale, 34 * scale, 17 * scale);
    ctx.fill();
    ctx.fillStyle = '#14151a';
    ctx.font = `bold ${Math.round(18 * scale)}px sans-serif`;
    ctx.fillText(`MECCARTPLACE · CENA ${idx + 1}/${activeList.length}`, 78 * scale, 819 * scale + slideY);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(34 * scale)}px sans-serif`;
    const tLines = wrapLines(ctx, sc.screenText || c.storyHeadline, 590 * scale).slice(0, 2);
    let ty = 874 * scale + slideY;
    for (const ln of tLines) {
      ctx.fillText(ln, 62 * scale, ty);
      ty += 42 * scale;
    }

    if (sc.voice) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `${Math.round(21 * scale)}px sans-serif`;
      ctx.fillText(sc.voice.slice(0, 48), 62 * scale, ty + 6 * scale);
    }

    if (c.priceLabel) {
      const pop = 0.85 + 0.15 * Math.min(1, sceneP * 5);
      ctx.save();
      ctx.translate(62 * scale, 982 * scale + slideY);
      ctx.scale(pop, pop);
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(0, 0, 230 * scale, 46 * scale, 23 * scale);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(25 * scale)}px sans-serif`;
      ctx.fillText(c.priceLabel, 22 * scale, 31 * scale);
      ctx.restore();
    }

    // Pulsing CTA on last scene
    if (idx === activeList.length - 1) {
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
      ctx.fillText((c.storyCta || 'Confira na vitrine ↗').slice(0, 34), -220 * scale, 8 * scale);
      ctx.restore();
    }
    ctx.restore();

    ctx.fillStyle = '#a1a7b3';
    ctx.font = `${Math.round(18 * scale)}px sans-serif`;
    ctx.fillText('Divulgação de link de afiliado · Confira no Story/Vitrine', 40 * scale, 1222 * scale);
  }

  function drawPreview() {
    const canvas = $('pub-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const c = getFormCreative();
    ensureImage(c.imageUrl);
    if (state.previewTab === 'story') {
      drawStoryOnCanvas(ctx, canvas.width, canvas.height, c);
    } else {
      const durSec = c.durationSeconds || 15;
      const durMs = durSec * 1000;
      drawReelFrame(ctx, canvas.width, canvas.height, c, state.reelElapsedMs);
      $('reel-progress-bar').style.width = `${Math.min(100, (state.reelElapsedMs / durMs) * 100)}%`;
      $('reel-time-label').textContent = `${(state.reelElapsedMs / 1000).toFixed(1)}s / ${durSec}s`;
    }
  }

  function stopReelLoop() {
    state.reelPlaying = false;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    $('reel-play-btn').textContent = '▶ Play';
  }

  function startReelLoop() {
    state.reelPlaying = true;
    state.reelLastTs = performance.now();
    $('reel-play-btn').textContent = '⏸ Pausar';
    const step = (ts) => {
      if (!state.reelPlaying || state.previewTab !== 'reel') return;
      const durMs = (Number($('pub-duration')?.value || 15)) * 1000;
      state.reelElapsedMs = (state.reelElapsedMs + (ts - state.reelLastTs)) % durMs;
      state.reelLastTs = ts;
      drawPreview();
      state.rafId = requestAnimationFrame(step);
    };
    state.rafId = requestAnimationFrame(step);
  }

  function setPreviewTab(tab) {
    state.previewTab = tab;
    const isStory = tab === 'story';
    $('tab-story').className = isStory ? 'btn btn-primary btn-sm' : 'btn btn-outline-primary btn-sm';
    $('tab-reel').className = !isStory ? 'btn btn-primary btn-sm' : 'btn btn-outline-primary btn-sm';
    $('ig-story-chrome').style.display = isStory ? 'flex' : 'none';
    $('ig-reel-chrome').style.display = !isStory ? 'flex' : 'none';
    $('reel-controls').style.display = !isStory ? 'flex' : 'none';
    if (isStory) stopReelLoop();
    drawPreview();
  }

  function preloadGallery(urls) {
    state.galleryImgs = [];
    for (const u of urls || []) {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => { if (!state.galleryImgs.includes(im)) state.galleryImgs.push(im); };
      im.src = u;
    }
  }

  function renderThumbs(urls, activeUrl) {
    preloadGallery(urls);
    const box = $('pub-thumbs');
    box.replaceChildren();
    for (const u of urls) {
      const img = el('img', `pub-thumb${u === activeUrl ? ' active' : ''}`);
      img.src = u;
      img.alt = 'Foto do produto';
      img.onclick = () => {
        $('pub-image-url').value = u;
        renderThumbs(urls, u);
        drawPreview();
      };
      box.append(img);
    }
  }

  function updateAffiliateBioLink(productId, explicitLink = '') {
    const elLink = $('pub-bio-link');
    if (!elLink) return;
    const prod = state.catalog.find((p) => p.id === productId);
    const raw = String(explicitLink || prod?.link || '').trim();
    elLink.href = /^https:\/\/./.test(raw) ? raw : '/links';
  }

  function loadCreative(c) {
    clearHandoff();
    state.currentCreativeId = c.id || '';
    state.currentVersion = c.updated_at;
    state.currentProductId = c.product_id || '';
    updateAffiliateBioLink(state.currentProductId, c.reelScript?.affiliateLink || '');
    $('pub-duration').value = String(c.reelScript?.durationSeconds || 15);
    $('pub-trigger').value = c.reelScript?.triggerType || 'custo_beneficio';
    state.accentColor = c.reelScript?.accentColor || '#d6b66b';
    $('pub-title').value = c.title || '';
    $('pub-campaign').value = c.campaign_id || 'story-preview';
    $('pub-headline').value = c.story_headline || c.title || '';
    $('pub-cta').value = c.story_cta || 'Confira a oferta na vitrine';
    $('pub-price').value = c.price_label || '';
    $('pub-show-price').checked = Boolean(c.price_label);
    $('pub-image-url').value = c.image_url || '';
    $('pub-caption').value = c.caption || '';

    const scenes = c.reelScript?.scenes || [];
    state.originalScenes = scenes;
    $('pub-s1-time').value = scenes[0]?.time || '0–5s';
    $('pub-s1-text').value = scenes[0]?.screenText || c.story_headline || '';
    $('pub-s1-voice').value = scenes[0]?.voice || '';
    $('pub-s2-time').value = scenes[1]?.time || '5–10s';
    $('pub-s2-text').value = scenes[1]?.screenText || c.price_label || 'Oferta verificada';
    $('pub-s2-voice').value = scenes[1]?.voice || '';
    $('pub-s3-time').value = scenes[2]?.time || '10–15s';
    $('pub-s3-text').value = scenes[2]?.screenText || c.story_cta || 'Confira na vitrine';
    $('pub-s3-voice').value = scenes[2]?.voice || '';

    const prod = state.catalog.find((p) => p.id === c.product_id);
    const imgs = prod?.images?.length ? prod.images : (c.image_url ? [c.image_url] : []);
    renderThumbs(imgs, c.image_url || imgs[0] || '');
    drawPreview();
  }

  function loadProduct(p) {
    clearHandoff();
    state.currentCreativeId = '';
    state.currentVersion = 0;
    state.originalScenes = [];
    state.accentColor = '#d6b66b';
    state.currentProductId = p.id;
    updateAffiliateBioLink(p.id, p.link || '');
    $('pub-title').value = `${p.name} · Story + Reel`;
    $('pub-campaign').value = `prod-${p.id}`.slice(0, 40);
    $('pub-headline').value = p.name.slice(0, 60);
    $('pub-cta').value = 'Confira a oferta na vitrine';
    $('pub-price').value = '';
    $('pub-show-price').checked = false;
    const firstImg = p.images?.[0] || p.image || '';
    $('pub-image-url').value = firstImg;
    $('pub-caption').value = `${p.name} na vitrine MECCARTPLACE! Confira pelo link da campanha. Divulgação de link de afiliado.`;
    $('pub-s1-time').value = '0–5s';
    $('pub-s1-text').value = p.name.slice(0, 32);
    $('pub-s1-voice').value = 'Destaque selecionado na nossa vitrine.';
    $('pub-s2-time').value = '5–10s';
    $('pub-s2-text').value = 'Confira a disponibilidade';
    $('pub-s2-voice').value = 'Veja os detalhes no anúncio.';
    $('pub-s3-time').value = '10–15s';
    $('pub-s3-text').value = 'Confira no Story / Vitrine';
    $('pub-s3-voice').value = 'Acesse o link da campanha MECCARTPLACE.';
    renderThumbs(p.images || [], firstImg);
    drawPreview();
  }

  function renderReport(res) {
    const box = $('pub-report');
    box.replaceChildren();
    if (res.testResult) {
      const tr = res.testResult;
      const summary = el('p', 'feed-title', tr.readyToPublish ? 'Validações da simulação concluídas' : 'Simulação concluída com pendências');
      const list = el('div', 'pub-checklist');
      for (const ch of tr.checks || []) {
        const row = el('div', 'pub-check-item');
        const badge = el('span', `pub-check-badge ${ch.ok ? 'ok' : 'fail'}`, ch.ok ? 'OK' : 'PENDENTE');
        const info = el('div');
        info.append(el('strong', '', ch.label), el('p', 'feed-detail', ch.detail));
        row.append(badge, info);
        list.append(row);
      }
      const pre = el('pre', 'pub-payload', JSON.stringify(tr.payloadPreview, null, 2));
      box.append(summary, list, pre);
      return;
    }
  }

  async function apiPost(payload) {
    const res = await fetch('/admin/team-data?scope=creatives', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Error(data.error || 'Erro ao comunicar com o servidor.');
    return data;
  }

  let handoffTicket = 0;
  let handoffPacket = null;

  function clearHandoff() {
    handoffTicket++;
    handoffPacket = null;
    $('pub-handoff-packet').hidden = true;
    $('pub-handoff-status').textContent = '';
    $('pub-handoff-prepare').disabled = false;
  }

  async function handoffRequest(action, id, version) {
    const response = await fetch('/admin/publication-handoff', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action,id,version}),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Não foi possível preparar a publicação.');
    return data;
  }

  $('pub-handoff-prepare').onclick = async () => {
    clearHandoff();
    const ticket = handoffTicket;
    $('pub-handoff-prepare').disabled = true;
    $('pub-handoff-status').textContent = 'Conferindo a versão aprovada…';
    try {
      const {packet} = await handoffRequest('prepare',state.currentCreativeId,state.currentVersion);
      if (ticket !== handoffTicket) return;
      handoffPacket = packet;
      $('pub-handoff-caption').value = packet.caption;
      $('pub-handoff-link').value = packet.shareUrl;
      $('pub-handoff-network').href = packet.destination;
      $('pub-handoff-network').textContent = 'Abrir ' + ({instagram:'Instagram',facebook:'Meta Business Suite',whatsapp:'WhatsApp Web'})[packet.channel];
      $('pub-handoff-editor').hidden = !packet.videoEditor;
      if (packet.videoEditor) $('pub-handoff-editor').href = '/admin/criativos?video=' + encodeURIComponent(packet.id) + '#editor-video';
      $('pub-handoff-record').hidden = packet.status === 'published';
      $('pub-handoff-record').disabled = false;
      $('pub-handoff-packet').hidden = false;
      $('pub-handoff-status').textContent = packet.affiliateVerified ? 'Link de afiliado conferido; consulte as conversões no parceiro.' : packet.tracked ? 'Link atribuído à campanha ativa.'
        : 'Link direto para o produto na vitrine. Atribuição disponível com uma campanha ativa.';
    } catch (error) { if (ticket === handoffTicket) $('pub-handoff-status').textContent = error.message; }
    finally { if (ticket === handoffTicket) $('pub-handoff-prepare').disabled = false; }
  };

  $('pub-handoff-copy').onclick = async () => {
    if (!handoffPacket) return;
    const ticket = handoffTicket;
    try {
      const {packet} = await handoffRequest('prepare',handoffPacket.id,handoffPacket.version);
      if (ticket !== handoffTicket) return;
      if(packet.channel==='whatsapp'&&location.origin==='https://feature-control-theme.meccartplace.pages.dev'){
        if(!packet.whatsappUrl)throw Error('Não foi possível validar o link rastreado do WhatsApp.');
        const text=packet.caption.split(packet.shareUrl).join(packet.whatsappUrl);
        await navigator.clipboard.writeText(text.includes(packet.whatsappUrl)?text:text+'\n\n'+packet.whatsappUrl);
      }else await navigator.clipboard.writeText(packet.caption + '\n\n' + packet.shareUrl);
      $('pub-handoff-status').textContent = 'Legenda aprovada e link copiados.';
    } catch (error) {
      if (ticket !== handoffTicket) return;
      $('pub-handoff-status').textContent = error.message;
      if(location.hostname!=='feature-control-theme.meccartplace.pages.dev')$('pub-handoff-caption').select();
      else { $('pub-handoff-packet').hidden=true; handoffPacket=null; }
    }
  };

  $('pub-handoff-record').onclick = async () => {
    if (!handoffPacket || !window.confirm('Você já publicou esta versão na rede social?')) return;
    const ticket = handoffTicket;
    $('pub-handoff-record').disabled = true;
    try {
      await handoffRequest('record_published',handoffPacket.id,handoffPacket.version);
      if (ticket !== handoffTicket) return;
      $('pub-handoff-record').hidden = true;
      $('pub-handoff-status').textContent = 'Publicação manual registrada no painel.';
    } catch (error) {
      if (ticket === handoffTicket) $('pub-handoff-status').textContent = error.message;
    } finally { if (ticket === handoffTicket) $('pub-handoff-record').disabled = false; }
  };

  async function approvedVersion() {
    const { creative } = await apiPost({ action: 'creative_export', id: state.currentCreativeId, version: state.currentVersion });
    return creative;
  }

  function exportImage(url) {
    if (!url) return Promise.resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    return img.decode().then(() => img, () => { throw Error('A imagem aprovada não pôde ser carregada.'); });
  }

  async function downloadStoryPng() {
    window.adminFeedback.set('pub-status', 'Preparando Story para download…', 'loading');
    try {
      const row = await approvedVersion();
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      drawStoryOnCanvas(canvas.getContext('2d'), 1080, 1920, exportFields(row), await exportImage(row.image_url));
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `story-${row.product_id || 'meccartplace'}.png`;
      a.click();
      window.adminFeedback.set('pub-status', 'Story da versão aprovada baixado.', 'success');
    } catch (error) {
      window.adminFeedback.set('pub-status', error.message, 'error');
    }
  }

  function exportFields(row) {
    return {
      productId: row.product_id, campaignId: row.campaign_id, title: row.title,
      storyHeadline: row.story_headline, storyCta: row.story_cta, priceLabel: row.price_label,
      accentColor: row.reelScript.accentColor, durationSeconds: row.reelScript.durationSeconds,
      scenes: row.reelScript.scenes || [],
    };
  }

  async function downloadReelWebm() {
    if (typeof MediaRecorder === 'undefined') {
      $('pub-status').textContent = 'Seu navegador não suporta gravação de vídeo via Canvas.';
      return;
    }
    const btn = $('pub-dl-reel');
    btn.disabled = true;
    let stream;
    try {
      const row = await approvedVersion();
      const c = exportFields(row);
      const images = await Promise.all((row.reelScript.imageUrls || [row.image_url]).map(exportImage));
      const seconds = [7, 15, 30, 45].includes(c.durationSeconds) ? c.durationSeconds : 15;
      window.adminFeedback.set('pub-status', `Renderizando Reel aprovado de ${seconds}s…`, 'loading');
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      stream = canvas.captureStream(24);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise((r) => { rec.onstop = r; });
      rec.start();
      const totalMs = seconds * 1000;
      const start = performance.now();
      while (performance.now() - start < totalMs) {
        const elapsed = performance.now() - start;
        drawReelFrame(ctx, 720, 1280, c, elapsed, images);
        await new Promise((r) => setTimeout(r, 42));
      }
      rec.stop();
      await done;
      const blob = new Blob(chunks, { type: 'video/webm' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `reel-${c.productId || 'meccartplace'}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      window.adminFeedback.set('pub-status', 'Reel da versão aprovada baixado.', 'success');
    } catch (error) {
      window.adminFeedback.set('pub-status', error.message, 'error');
    } finally {
      stream?.getTracks().forEach(track => track.stop());
      btn.disabled = false;
    }
  }

  async function init() {
    window.adminFeedback.set('pub-status', 'Buscando criativos e produtos…', 'loading');
    const res = await fetch('/admin/team-data?scope=creatives');
    if (!res.ok) throw Error('Falha ao carregar os criativos.');
    const data = await res.json().catch(() => ({}));
    state.creatives = data.creatives || [];
    state.catalog = data.insights?.catalog || [];
    renderQueue(data.publishQueue || []);
    window.adminFeedback.set('pub-status', '');

    const crSel = $('pub-creative-select');
    for (const c of state.creatives) {
      const opt = el('option', '', `${c.title} (${c.status})`);
      opt.value = c.id;
      crSel.append(opt);
    }

    const prSel = $('pub-product-select');
    for (const p of state.catalog) {
      const opt = el('option', '', `${p.name}${p.price ? ` · ${p.price}` : ''}`);
      opt.value = p.id;
      prSel.append(opt);
    }

    const qId = new URLSearchParams(location.search).get('creative');
    const initialCreative = qId ? state.creatives.find(x=>x.id===qId) : state.creatives[0];
    if (initialCreative) {
      crSel.value = initialCreative.id;
      loadCreative(initialCreative);
    } else if (qId) {
      crSel.value = '';
      prSel.value = '';
      window.adminFeedback.set('pub-status','Criativo indisponível. Selecione outro criativo ou produto.','error');
    } else if (state.catalog[0]) {
      prSel.value = state.catalog[0].id;
      loadProduct(state.catalog[0]);
    } else {
      drawPreview();
    }

    crSel.onchange = () => {
      const c = state.creatives.find((x) => x.id === crSel.value);
      if (c) {prSel.value='';loadCreative(c);}
    };
    prSel.onchange = () => {
      const p = state.catalog.find((x) => x.id === prSel.value);
      if (p) {crSel.value='';loadProduct(p);}
    };

    $('pub-safezone-toggle').onchange = () => {
      $('safe-zone-overlay').classList.toggle('visible', $('pub-safezone-toggle').checked);
    };

    $('tab-story').onclick = () => setPreviewTab('story');
    $('tab-reel').onclick = () => setPreviewTab('reel');
    $('reel-play-btn').onclick = () => (state.reelPlaying ? stopReelLoop() : startReelLoop());
    $('reel-restart-btn').onclick = () => {
      state.reelElapsedMs = 0;
      drawPreview();
      if (!state.reelPlaying) startReelLoop();
    };

    const liveIds = ['pub-duration', 'pub-trigger', 'pub-title', 'pub-campaign', 'pub-headline', 'pub-cta', 'pub-price', 'pub-show-price', 'pub-image-url', 'pub-caption', 'pub-s1-time', 'pub-s1-text', 'pub-s1-voice', 'pub-s2-time', 'pub-s2-text', 'pub-s2-voice', 'pub-s3-time', 'pub-s3-text', 'pub-s3-voice'];
    for (const id of liveIds) {
      $(id).addEventListener('input', drawPreview);
      $(id).addEventListener('change', drawPreview);
    }

    $('pub-save-btn').onclick = async () => {
      if ($('pub-save-btn').disabled) return;
      $('pub-save-btn').disabled=true;
      window.adminFeedback.set('pub-status', 'Salvando rascunho na fila…', 'loading');
      try {
        const out = await apiPost({ action: 'creative_save_manual', creative: getFormCreative() });
        state.creatives = out.creatives || state.creatives;
        const saved = state.creatives.find(row => row.id === out.savedCreative?.id);
        if (saved) {
          if (![...crSel.options].some(option => option.value === saved.id)) {
            const option = el('option', '', saved.title);
            option.value = saved.id;
            crSel.append(option);
          }
          crSel.options[[...crSel.options].findIndex(o=>o.value===saved.id)].textContent=saved.title+' ('+saved.status+')';
          crSel.value = saved.id;
          loadCreative(saved);
        }
        window.adminFeedback.set('pub-status', `Rascunho "${out.savedCreative?.title}" salvo sem usar cota de IA!`, 'success');
      } catch (e) {
        window.adminFeedback.set('pub-status', e.message, 'error');
      } finally { $('pub-save-btn').disabled=false; }
    };

    $('pub-test-btn').onclick = async () => {
      window.adminFeedback.set('pub-status', 'Executando simulação de publicação…', 'loading');
      try {
        const out = await apiPost({ action: 'creative_test_publish', creative: getFormCreative() });
        renderReport(out);
        window.adminWorkspace?.show('resultado-publicacao', { scroll: true });
        window.adminFeedback.set('pub-status', out.testResult?.readyToPublish
          ? 'Simulação concluída. O material aprovado pode ser enviado manualmente.'
          : 'Simulação concluída. Confira as pendências no relatório.', 'info');
      } catch (e) {
        window.adminFeedback.set('pub-status', e.message, 'error');
      }
    };

    $('pub-dl-story').onclick = downloadStoryPng;
    $('pub-dl-reel').onclick = downloadReelWebm;
    const previewRelease=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
    async function verifiedText(id,version,whatsapp=false){
      const {packet}=await handoffRequest('prepare',id,version);
      if(whatsapp){
        if(!packet.whatsappUrl)throw Error('Não foi possível validar o link rastreado do WhatsApp.');
        const caption=packet.caption.split(packet.shareUrl).join(packet.whatsappUrl);
        return caption.includes(packet.whatsappUrl)?caption:caption+'\n\n'+packet.whatsappUrl;
      }
      return packet.caption+'\n\n'+packet.shareUrl;
    }
    $('pub-copy-caption').onclick = async () => {
      try {
        const content=previewRelease?await verifiedText(state.currentCreativeId,state.currentVersion):(await approvedVersion()).caption;
        await navigator.clipboard.writeText(content);
        window.adminFeedback.set('pub-status', 'Legenda da versão aprovada copiada.', 'success');
      } catch (error) {
        window.adminFeedback.set('pub-status', error.message, 'error');
      }
    };
    const buildWhatsappBlast = (c, customLink = '') => {
      const prod = state.catalog.find(p => p.id === c.productId);
      const affiliateLink = prod?.link || '';
      const link = affiliateLink || customLink || `${location.origin}/?mc_campaign=${encodeURIComponent(c.campaignId || 'whatsapp')}&utm_source=whatsapp&utm_medium=status${c.productId ? '#' + encodeURIComponent(c.productId) : ''}`;
      const head = c.storyHeadline || c.title || 'Oferta conferida';
      const priceLine = c.priceLabel ? `💰 *${c.priceLabel}* (conferido)\n\n` : '\n';
      const body = (c.caption || c.storyCta || 'Confira os detalhes da oferta.').trim();
      return `🔥 *${head}*\n${priceLine}${body}\n\n👉 Comprar com desconto: ${link}`;
    };
    if ($('pub-copy-whatsapp')) {
      $('pub-copy-whatsapp').onclick = async () => {
        try {
          await navigator.clipboard.writeText(previewRelease?await verifiedText(state.currentCreativeId,state.currentVersion,true):buildWhatsappBlast(getFormCreative()));
          window.adminFeedback.set('pub-status', previewRelease?'Legenda aprovada e link conferido copiados.':'Disparo de WhatsApp copiado com link UTM!', 'success');
        } catch (error) {
          window.adminFeedback.set('pub-status', error.message || 'Erro ao copiar.', 'error');
        }
      };
    }
    if ($('pub-handoff-whatsapp')) {
      $('pub-handoff-whatsapp').onclick = async () => {
        try {
          if(previewRelease){
            if(!handoffPacket)throw Error('Prepare a versão aprovada primeiro.');
            const packet=handoffPacket;
            const content=await verifiedText(packet.id,packet.version,true);
            if(handoffPacket!==packet)return;
            await navigator.clipboard.writeText(content);
            window.adminFeedback.set('pub-handoff-status','Legenda aprovada e link conferido copiados.','success');
            return;
          }
          const base = $('pub-handoff-link')?.value || '';
          const sep = base.includes('?') ? '&' : '?';
          const waLink = base ? `${base.split('#')[0]}${sep}utm_source=whatsapp&utm_medium=status${base.includes('#') ? '#' + base.split('#')[1] : ''}` : '';
          const c = { ...getFormCreative(), caption: $('pub-handoff-caption')?.value || getFormCreative().caption };
          await navigator.clipboard.writeText(buildWhatsappBlast(c, waLink));
          window.adminFeedback.set('pub-handoff-status', 'Mensagem de WhatsApp copiada!', 'success');
        } catch (error) {
          window.adminFeedback.set('pub-handoff-status', error.message || 'Erro ao copiar.', 'error');
        }
      };
    }
  }

  function renderQueue(items) {
    const qBox = $('pub-queue');
    if (!qBox) return;
    qBox.replaceChildren();
    const clean=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
    const clear=()=>{const line=el('p','clean-status-line','✓ Sem pendências');line.dataset.cleanTone='ready';qBox.append(line);};
    if (!items.length) {
      if(clean)clear();else qBox.append(el('p', 'hint', 'Nenhuma publicação agendada na fila.'));
      return;
    }
    const resolved=clean?items.filter(item=>['cancelled','published'].includes(item.status)):[];
    const active=clean?items.filter(item=>!resolved.includes(item)):items;
    const history=el('details','route-options clean-card-details');
    history.append(el('summary','','Resolvidos · '+resolved.length));
    if(clean&&!active.length)clear();
    for (const item of [...active,...resolved]) {
      const row = el('div', clean?'clean-card':'pub-check-item');
      const stClass = item.status === 'published' ? 'ok' : item.status === 'error' ? 'fail' : 'ok';
      const stLabel = item.status === 'published' ? 'PUBLICADO' : item.status === 'error' ? 'ERRO' : item.status === 'cancelled' ? 'CANCELADO' : 'RETIDO';
      const badge = el('span', `pub-check-badge ${stClass}`, stLabel);
      const info = el('div');
      info.style.flex = '1';
      info.append(
        el('strong', '', `${item.title} · ${item.target}`),
        el('p', 'feed-detail', `${new Date(item.scheduled_at).toLocaleString('pt-BR')}${item.result_note ? ` — ${item.result_note}` : ''}`)
      );
      const actions=clean?el('div','actions clean-card-actions'):row;
      if(clean){
        const top=el('div','clean-card-top');
        const stateLabels={published:'Publicado',cancelled:'Cancelado',held:'Retido',error:'Erro'};
        const tones={published:'ready',cancelled:'waiting',held:'pending',error:'blocked'};
        const stateBadge=el('span','clean-badge',stateLabels[item.status]||'Aguardando');
        stateBadge.dataset.cleanTone=tones[item.status]||'waiting';
        top.append(el('span','',item.target),stateBadge);
        row.append(top,el('strong','clean-card-value',item.title));
        const detail=el('details','route-options clean-card-details');
        detail.append(el('summary','','Detalhes do registro'),el('p','hint',new Date(item.scheduled_at).toLocaleString('pt-BR')));
        if(item.result_note)detail.append(el('p','hint',item.result_note));
        actions.append(detail);row.append(actions);
      }else row.append(badge,info);
      if (item.status === 'held') {
        const cancelBtn = el('button', 'btn btn-outline-secondary btn-sm', 'Cancelar');
        cancelBtn.type = 'button';
        cancelBtn.onclick = async () => {
          if(!confirm('Cancelar o agendamento de “'+item.title+'”?'))return;
          cancelBtn.disabled = true;
          try {
            const out = await apiPost({ action: 'creative_schedule_cancel', id: item.id });
            renderQueue(out.publishQueue || []);
            window.adminFeedback.set('pub-status', 'Agendamento cancelado.', 'success');
          } catch (error) {
            window.adminFeedback.set('pub-status', error.message, 'error');
            cancelBtn.disabled = false;
          }
        };
        if(clean)actions.prepend(cancelBtn);else actions.append(cancelBtn);
      } else if (['cancelled','published','error'].includes(item.status)) {
        const remove=el('button','btn btn-outline-danger btn-sm','Excluir da fila');
        remove.type='button';
        remove.onclick=async()=>{
          if (!confirm('Arquivar “'+item.title+'” na fila interna? O criativo e as redes sociais serão preservados.'))return;
          remove.disabled=true;
          try {
            const out=await apiPost({action:'creative_queue_remove',id:item.id,createdAt:item.created_at,status:item.status});
            renderQueue(out.publishQueue);
            window.adminFeedback.set('pub-status','Registro retirado da fila.','success');
          } catch(error) {
            remove.disabled=false;
            window.adminFeedback.set('pub-status',error.message,'error');
          }
        };
        actions.append(remove);
      }
      (resolved.includes(item)?history:qBox).append(row);
    }
    if(resolved.length)qBox.append(history);
  }

  document.addEventListener('admin-workspace-change', event => {
    if (event.detail !== 'editar-criativo' && state.reelPlaying) stopReelLoop();
  });
  init().catch(() => {
    window.adminFeedback.set('pub-status', 'Não foi possível carregar a Sala de Publicação.');
  });
})();


