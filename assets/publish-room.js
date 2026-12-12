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
    currentProductId: '',
    previewTab: 'story',
    loadedImg: null,
    loadedImgUrl: '',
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
        { time: $('pub-s1-time').value.trim() || '0–5s', screenText: $('pub-s1-text').value.trim(), voice: $('pub-s1-voice').value.trim() },
        { time: $('pub-s2-time').value.trim() || '5–10s', screenText: $('pub-s2-text').value.trim(), voice: $('pub-s2-voice').value.trim() },
        { time: $('pub-s3-time').value.trim() || '10–15s', screenText: $('pub-s3-text').value.trim(), voice: $('pub-s3-voice').value.trim() },
      ],
    };
  }

  function ensureImage(url) {
    if (!url) {
      state.loadedImg = null;
      state.loadedImgUrl = '';
      drawPreview();
      return;
    }
    if (state.loadedImgUrl === url && state.loadedImg) return;
    state.loadedImgUrl = url;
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

  function drawStoryOnCanvas(ctx, w, h, c) {
    const scale = w / 1080;
    ctx.fillStyle = '#121318';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d6b66b';
    ctx.fillRect(0, 0, w, 16 * scale);

    ctx.fillStyle = '#d6b66b';
    ctx.font = `bold ${Math.round(34 * scale)}px sans-serif`;
    ctx.fillText('MECCARTPLACE', 72 * scale, 130 * scale);

    if (state.loadedImg) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(90 * scale, 190 * scale, 900 * scale, 880 * scale, 36 * scale);
      ctx.clip();
      ctx.drawImage(state.loadedImg, 90 * scale, 190 * scale, 900 * scale, 880 * scale);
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

  function drawReelFrame(ctx, w, h, c, elapsedMs) {
    const scale = w / 720;
    const totalMs = (c.durationSeconds || 15) * 1000;
    const scenes = c.scenes.filter((s) => s.screenText || s.voice);
    const activeList = scenes.length ? scenes : [{ screenText: c.storyHeadline, voice: c.storyCta }];
    const idx = Math.min(activeList.length - 1, Math.floor((elapsedMs / totalMs) * activeList.length));
    const sc = activeList[idx];
    const zoom = 1 + ((elapsedMs % 5000) / 5000) * 0.09;

    ctx.fillStyle = '#121318';
    ctx.fillRect(0, 0, w, h);

    if (state.loadedImg) {
      ctx.save();
      ctx.translate(360 * scale, 460 * scale);
      ctx.scale(zoom, zoom);
      ctx.drawImage(state.loadedImg, -270 * scale, -270 * scale, 540 * scale, 540 * scale);
      ctx.restore();
    } else {
      ctx.fillStyle = '#1d2029';
      ctx.fillRect(90 * scale, 190 * scale, 540 * scale, 540 * scale);
    }

    ctx.fillStyle = 'rgba(18,19,24,0.84)';
    ctx.beginPath();
    ctx.roundRect(36 * scale, 800 * scale, 600 * scale, 240 * scale, 20 * scale);
    ctx.fill();

    ctx.fillStyle = '#d6b66b';
    ctx.font = `bold ${Math.round(22 * scale)}px sans-serif`;
    ctx.fillText(`MECCARTPLACE · CENA ${idx + 1}/${activeList.length}`, 64 * scale, 846 * scale);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(32 * scale)}px sans-serif`;
    const tLines = wrapLines(ctx, sc.screenText || c.storyHeadline, 540 * scale).slice(0, 2);
    let ty = 898 * scale;
    for (const ln of tLines) {
      ctx.fillText(ln, 64 * scale, ty);
      ty += 40 * scale;
    }

    if (sc.voice) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `${Math.round(21 * scale)}px sans-serif`;
      ctx.fillText(sc.voice.slice(0, 48), 64 * scale, ty + 6 * scale);
    }

    if (c.priceLabel) {
      ctx.fillStyle = '#10b981';
      ctx.font = `bold ${Math.round(26 * scale)}px sans-serif`;
      ctx.fillText(c.priceLabel, 64 * scale, 1018 * scale);
    }

    ctx.fillStyle = '#a1a7b3';
    ctx.font = `${Math.round(18 * scale)}px sans-serif`;
    ctx.fillText('Divulgação de link de afiliado · Confira no Story/Vitrine', 40 * scale, 1210 * scale);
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

  function renderThumbs(urls, activeUrl) {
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

  function loadCreative(c) {
    state.currentCreativeId = c.id || '';
    state.currentProductId = c.product_id || '';
    $('pub-duration').value = String(c.reelScript?.durationSeconds || 15);
    $('pub-trigger').value = c.reelScript?.triggerType || 'custo_beneficio';
    $('pub-title').value = c.title || '';
    $('pub-campaign').value = c.campaign_id || 'story-preview';
    $('pub-headline').value = c.story_headline || c.title || '';
    $('pub-cta').value = c.story_cta || 'Confira a oferta na vitrine';
    $('pub-price').value = c.price_label || '';
    $('pub-show-price').checked = Boolean(c.price_label);
    $('pub-image-url').value = c.image_url || '';
    $('pub-caption').value = c.caption || '';

    const scenes = c.reelScript?.scenes || [];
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
    state.currentCreativeId = '';
    state.currentProductId = p.id;
    $('pub-title').value = `${p.name} · Story + Reel`;
    $('pub-campaign').value = `prod-${p.id}`.slice(0, 40);
    $('pub-headline').value = p.name.slice(0, 60);
    $('pub-cta').value = 'Confira a oferta na vitrine';
    $('pub-price').value = p.price || '';
    $('pub-show-price').checked = Boolean(p.price);
    const firstImg = p.images?.[0] || p.image || '';
    $('pub-image-url').value = firstImg;
    $('pub-caption').value = `${p.name}${p.price ? ` por ${p.price}` : ''} na vitrine MECCARTPLACE! Confira pelo link da campanha. Divulgação de link de afiliado.`;
    $('pub-s1-time').value = '0–5s';
    $('pub-s1-text').value = p.name.slice(0, 32);
    $('pub-s1-voice').value = 'Destaque selecionado na nossa vitrine.';
    $('pub-s2-time').value = '5–10s';
    $('pub-s2-text').value = p.price || 'Disponibilidade verificada';
    $('pub-s2-voice').value = 'Conferido com envio rápido e garantia.';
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
      const summary = el('p', 'feed-title', tr.readyToPublish ? 'Simulação aprovada: pronto para publicação real!' : 'Simulação concluída com pendências');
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
    if (res.publishResult) {
      const pr = res.publishResult;
      box.append(el('p', 'feed-title', pr.socialNote));
    }
  }

  async function apiPost(payload) {
    const res = await fetch('/admin/team-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Error(data.error || 'Erro ao comunicar com o servidor.');
    return data;
  }

  async function downloadStoryPng() {
    const c = getFormCreative();
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    drawStoryOnCanvas(canvas.getContext('2d'), 1080, 1920, c);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `story-${c.productId || 'meccartplace'}.png`;
    a.click();
    $('pub-status').textContent = 'Story PNG (1080×1920) baixado!';
  }

  async function downloadReelWebm() {
    if (typeof MediaRecorder === 'undefined') {
      $('pub-status').textContent = 'Seu navegador não suporta gravação de vídeo via Canvas.';
      return;
    }
    const btn = $('pub-dl-reel');
    btn.disabled = true;
    $('pub-status').textContent = 'Renderizando vídeo Reel 15s (aguarde ~12s)…';
    try {
      const c = getFormCreative();
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(24);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise((r) => { rec.onstop = r; });
      rec.start();
      const totalMs = 12000;
      const start = performance.now();
      while (performance.now() - start < totalMs) {
        const elapsed = ((performance.now() - start) / totalMs) * 15000;
        drawReelFrame(ctx, 720, 1280, c, elapsed);
        await new Promise((r) => setTimeout(r, 42));
      }
      rec.stop();
      await done;
      const blob = new Blob(chunks, { type: 'video/webm' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `reel-${c.productId || 'meccartplace'}.webm`;
      a.click();
      $('pub-status').textContent = 'Vídeo Reel (720×1280) baixado!';
    } catch {
      $('pub-status').textContent = 'Falha ao exportar vídeo Reel.';
    } finally {
      btn.disabled = false;
    }
  }

  async function init() {
    const res = await fetch('/admin/team-data');
    const data = await res.json().catch(() => ({}));
    state.creatives = data.creatives || [];
    state.catalog = data.insights?.catalog || [];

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
    const initialCreative = (qId && state.creatives.find((x) => x.id === qId)) || state.creatives[0];
    if (initialCreative) {
      crSel.value = initialCreative.id;
      loadCreative(initialCreative);
    } else if (state.catalog[0]) {
      prSel.value = state.catalog[0].id;
      loadProduct(state.catalog[0]);
    } else {
      drawPreview();
    }

    crSel.onchange = () => {
      const c = state.creatives.find((x) => x.id === crSel.value);
      if (c) loadCreative(c);
    };
    prSel.onchange = () => {
      const p = state.catalog.find((x) => x.id === prSel.value);
      if (p) loadProduct(p);
    };

    $('pub-mode').onchange = () => {
      const isLive = $('pub-mode').value === 'live';
      $('pub-live-btn').style.display = isLive ? 'inline-flex' : 'none';
      $('pub-status').textContent = isLive
        ? 'Modo Publicação Real ativo: o botão verde publica diretamente na conta conectada.'
        : 'Modo Teste ativo: nenhuma postagem real será enviada.';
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
      $('pub-status').textContent = 'Salvando rascunho na fila…';
      try {
        const out = await apiPost({ action: 'creative_save_manual', creative: getFormCreative() });
        state.currentCreativeId = out.savedCreative?.id || state.currentCreativeId;
        state.creatives = out.creatives || state.creatives;
        $('pub-status').textContent = `Rascunho "${out.savedCreative?.title}" salvo sem usar cota de IA!`;
      } catch (e) {
        $('pub-status').textContent = e.message;
      }
    };

    $('pub-test-btn').onclick = async () => {
      $('pub-status').textContent = 'Executando simulação de publicação…';
      try {
        const out = await apiPost({ action: 'creative_test_publish', creative: getFormCreative() });
        renderReport(out);
        $('pub-status').textContent = out.testResult?.readyToPublish
          ? 'Simulação aprovada! Tudo pronto para publicar.'
          : 'Simulação concluída: veja as pendências no relatório abaixo.';
      } catch (e) {
        $('pub-status').textContent = e.message;
      }
    };

    $('pub-live-btn').onclick = async () => {
      const c = getFormCreative();
      if (!confirm(`Confirmar PUBLICAÇÃO REAL em "${$('pub-target').selectedOptions[0].textContent}" para "${c.title}"?`)) return;
      $('pub-status').textContent = 'Publicando na rede conectada…';
      try {
        const out = await apiPost({ action: 'creative_publish_social', creative: c });
        renderReport(out);
        $('pub-status').textContent = out.publishResult?.socialNote || 'Publicado com sucesso!';
      } catch (e) {
        $('pub-status').textContent = e.message;
      }
    };

    $('pub-dl-story').onclick = downloadStoryPng;
    $('pub-dl-reel').onclick = downloadReelWebm;
  }

  init().catch(() => {
    $('pub-status').textContent = 'Não foi possível carregar a Sala de Publicação.';
  });
})();
