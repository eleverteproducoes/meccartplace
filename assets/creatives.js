(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const reqNames = {
    researcher: 'Lívia (Curadoria)',
    priceintel: 'Lucas (Preços)',
    producthunter: 'Caio (Fotos)',
    analyst: 'Rafaela (Experimento)',
    owner: 'CEO / Admin',
  };
  const statusMap = {
    pending_review: ['Em revisão', 'warning'],
    approved: ['Aprovado', 'ok'],
    published: ['Publicado', 'ok'],
    archived: ['Arquivado', 'error'],
  };

  let busy = false;

  async function renderStoryPng(c) {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#121318';
    ctx.fillRect(0, 0, 1080, 1920);
    ctx.fillStyle = '#d6b66b';
    ctx.fillRect(0, 0, 1080, 16);

    ctx.fillStyle = '#d6b66b';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('MECCARTPLACE', 72, 110);

    if (c.image_url) {
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = c.image_url;
        });
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(90, 180, 900, 900, 36);
        ctx.clip();
        ctx.drawImage(img, 90, 180, 900, 900);
        ctx.restore();
      } catch {}
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 58px sans-serif';
    const words = String(c.story_headline || c.title).split(' ');
    let line = '';
    let y = 1200;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > 920) {
        ctx.fillText(line, 80, y);
        line = w;
        y += 72;
      } else line = test;
    }
    if (line) ctx.fillText(line, 80, y);

    if (c.price_label) {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(80, y + 40, 360, 84, 42);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(c.price_label, 120, y + 96);
      y += 120;
    }

    ctx.fillStyle = '#d6b66b';
    ctx.beginPath();
    ctx.roundRect(80, 1520, 920, 110, 24);
    ctx.fill();
    ctx.fillStyle = '#171719';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText(c.story_cta || 'Confira a oferta na vitrine', 120, 1590);

    ctx.fillStyle = '#a1a7b3';
    ctx.font = '26px sans-serif';
    ctx.fillText(`Link da campanha: /?mc_campaign=${c.campaign_id}`, 80, 1730);
    ctx.fillText('Divulgação de link de afiliado · MECCARTPLACE', 80, 1780);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `story-${c.product_id || 'meccartplace'}.png`;
    a.click();
  }

  async function renderReelVideo(c, btn) {
    if (typeof MediaRecorder === 'undefined') {
      $('cr-status').textContent = 'Seu navegador não suporta gravação de vídeo via Canvas.';
      return;
    }
    btn.disabled = true;
    $('cr-status').textContent = 'Renderizando vídeo Reel 15s (aguarde ~12s)…';
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      let loadedImg = null;
      if (c.image_url) {
        try {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = c.image_url; });
          loadedImg = im;
        } catch {}
      }

      const scenes = c.reelScript?.scenes?.length
        ? c.reelScript.scenes
        : [{ screenText: c.story_headline || c.title }, { screenText: c.story_cta || 'Confira na vitrine' }];
      const stream = canvas.captureStream(24);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const done = new Promise((resolve) => { rec.onstop = resolve; });

      rec.start();
      const totalMs = 12000;
      const start = performance.now();
      const accent = c.reelScript?.accentColor || '#d6b66b';
      while (performance.now() - start < totalMs) {
        const elapsed = performance.now() - start;
        const rawIdx = (elapsed / totalMs) * scenes.length;
        const idx = Math.min(scenes.length - 1, Math.floor(rawIdx));
        const sceneP = Math.min(1, Math.max(0, rawIdx - idx));
        const ease = 1 - Math.pow(1 - sceneP, 3);
        const sc = scenes[idx];

        ctx.fillStyle = '#0e1015';
        ctx.fillRect(0, 0, 720, 1280);
        if (loadedImg) {
          ctx.save();
          ctx.globalAlpha = 0.22;
          ctx.translate(360, 640);
          ctx.scale(1.65, 1.65);
          ctx.drawImage(loadedImg, -360, -360, 720, 720);
          ctx.restore();
        }
        const grad = ctx.createLinearGradient(0, 0, 0, 1280);
        grad.addColorStop(0, 'rgba(12,14,19,0.72)');
        grad.addColorStop(0.5, 'rgba(12,14,19,0.35)');
        grad.addColorStop(1, 'rgba(12,14,19,0.92)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 720, 1280);

        const glowX = 720 * (0.5 + 0.25 * Math.sin(elapsed / 1400));
        const glowY = 1280 * (0.34 + 0.08 * Math.cos(elapsed / 1100));
        const rad = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, 340);
        rad.addColorStop(0, accent + '44');
        rad.addColorStop(1, 'transparent');
        ctx.fillStyle = rad;
        ctx.fillRect(0, 0, 720, 1280);

        const motions = ['zoom_out', 'pan_right', 'zoom_in', 'pan_left'];
        const motion = sc.motion || motions[idx % motions.length];
        let zoom = 1 + ease * 0.1;
        let panX = 0;
        const panY = Math.sin(elapsed / 650) * 6;
        if (motion === 'zoom_out') zoom = 1.16 - ease * 0.12;
        else if (motion === 'pan_left') panX = (0.5 - ease) * 26;
        else if (motion === 'pan_right') panX = (ease - 0.5) * 26;

        if (loadedImg) {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(70, 150, 580, 580, 34);
          ctx.clip();
          ctx.translate(360 + panX, 440 + panY);
          ctx.scale(zoom, zoom);
          ctx.drawImage(loadedImg, -290, -290, 580, 580);
          ctx.restore();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(70, 150, 580, 580, 34);
          ctx.stroke();
        }

        const enterP = Math.min(1, sceneP * 4.2);
        const slideY = (1 - enterP) * 24;
        ctx.save();
        ctx.globalAlpha = enterP;
        ctx.fillStyle = 'rgba(16,18,24,0.86)';
        ctx.beginPath();
        ctx.roundRect(36, 770 + slideY, 648, 275, 24);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(62, 796 + slideY, 220, 34, 17);
        ctx.fill();
        ctx.fillStyle = '#14151a';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(`MECCARTPLACE · CENA ${idx + 1}/${scenes.length}`, 78, 819 + slideY);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(String(sc.screenText || c.story_headline || '').slice(0, 34), 62, 874 + slideY);
        if (sc.voice) {
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '21px sans-serif';
          ctx.fillText(String(sc.voice).slice(0, 48), 62, 922 + slideY);
        }
        if (c.price_label) {
          ctx.fillStyle = '#10b981';
          ctx.font = 'bold 28px sans-serif';
          ctx.fillText(c.price_label, 62, 998 + slideY);
        }
        ctx.restore();

        ctx.fillStyle = '#a1a7b3';
        ctx.font = '18px sans-serif';
        ctx.fillText('Divulgação de link de afiliado · Confira no Story/Vitrine', 70, 1210);
        await new Promise((r) => setTimeout(r, 42));
      }
      rec.stop();
      await done;

      const blob = new Blob(chunks, { type: 'video/webm' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `reel-${c.product_id || 'meccartplace'}.webm`;
      a.click();
      $('cr-status').textContent = 'Vídeo Reel gerado e baixado!';
    } catch (e) {
      $('cr-status').textContent = 'Falha ao gerar vídeo Reel.';
    } finally {
      btn.disabled = false;
    }
  }

  function renderBenchmarks(data) {
    const bmBox = $('bm-list');
    if (!bmBox) return;
    bmBox.replaceChildren();
    const bms = data.benchmarks || [];
    if (!bms.length) {
      bmBox.append(el('span', 'hint', 'Nenhuma referência salva ainda. Adicione acima ou marque um criativo como sucesso.'));
      return;
    }
    for (const b of bms.slice(0, 10)) {
      const badge = el('span', 'council-badge', `${b.source === 'internal' ? '★ Site' : '↗ Externo'} · ${b.title}${b.winning_hook ? ` ("${b.winning_hook.slice(0, 40)}")` : ''}`);
      bmBox.append(badge);
    }
  }

  function renderEpcBar(data) {
    const bar = $('cr-epc-bar');
    if (!bar) return;
    bar.replaceChildren();
    const epc = data.epc || {};
    const epcStr = `R$ ${((epc.overallEpcCents || 0) / 100).toFixed(2).replace('.', ',')}`;
    const revStr = `R$ ${((epc.totalIncomeCents || 0) / 100).toFixed(2).replace('.', ',')}`;
    bar.append(
      el('span', 'council-badge', `Cliques 30d: ${epc.totalClicks || 0}`),
      el('span', 'council-badge', `Receita: ${revStr}`),
      el('span', 'council-badge', `EPC Médio: ${epcStr}/clique`),
      el('span', 'council-badge', `Alertas de Preço (Leads): ${data.priceAlertsCount || 0}`),
      el('span', 'council-badge', `Guias SEO (/guia): ${(data.seoGuides || []).length}`)
    );
  }

  function render(data) {
    renderEpcBar(data);
    renderBenchmarks(data);
    const list = $('cr-list');
    list.replaceChildren();
    const items = data.creatives || [];
    if (!items.length) {
      list.append(el('p', 'hint', 'Nenhum criativo gerado ainda. Clique em "Piloto Lattafa Asad" acima para iniciar.'));
      return;
    }

    for (const c of items) {
      const card = el('article', 'agent-card');
      card.style.setProperty('--agent-color', '#ec4899');

      const head = el('div', 'feed-meta');
      const [stLabel, stKind] = statusMap[c.status] || ['Em revisão', 'warning'];
      const st = el('span', 'feed-status', stLabel);
      st.dataset.status = stKind;
      const durLabel = c.reelScript?.durationSeconds ? `${c.reelScript.durationSeconds}s` : '15s';
      const trigLabel = c.reelScript?.triggerLabel || '';
      head.append(
        el('strong', '', reqNames[c.requester_id] || c.requester_id),
        el('span', 'council-badge', c.format === 'reel' ? `Reel ${durLabel}` : c.format === 'story' ? `Story ${durLabel}` : `Story + Reel ${durLabel}`),
        ...(trigLabel ? [el('span', 'council-badge', `Gatilho: ${trigLabel}`)] : []),
        st,
        el('span', '', new Date(c.updated_at).toLocaleString('pt-BR'))
      );

      const title = el('h3', 'feed-title', c.title);
      const info = el('p', 'feed-detail', `Campanha: ${c.campaign_id}${c.price_label ? ` · Preço conferido: ${c.price_label}` : ' · Versão sem preço'}${c.hypothesis ? ` · Hipótese: ${c.hypothesis}` : ''}`);

      const scriptBox = el('div', 'agent-last');
      scriptBox.append(el('strong', '', `Roteiro ${c.reelScript?.duration || '15s'} + Gatilho & Direção Visual`));
      if (c.reelScript?.triggerHook || c.reelScript?.visualDirection) {
        const strat = el('p', 'feed-detail', `${c.reelScript.triggerHook ? `Gancho: "${c.reelScript.triggerHook}"` : ''}${c.reelScript.visualDirection ? ` · Visual: ${c.reelScript.visualDirection}` : ''}`);
        strat.style.marginTop = '4px';
        scriptBox.append(strat);
      }
      const scenes = c.reelScript?.scenes || [];
      if (scenes.length) {
        for (const sc of scenes) {
          const row = el('div', 'scene-step');
          const t = el('span', 'scene-time', sc.time || 'Cena');
          const body = el('div', 'scene-body');
          body.append(
            el('strong', '', sc.screenText || ''),
            el('small', '', `${sc.visual ? `Visual: ${sc.visual}` : ''}${sc.voice ? ` · Fala: ${sc.voice}` : ''}`)
          );
          row.append(t, body);
          scriptBox.append(row);
        }
      } else {
        scriptBox.append(document.createTextNode(c.story_headline));
      }

      const capBox = el('div', 'agent-last');
      capBox.append(el('strong', '', 'Legenda + Aviso de Afiliado'), document.createTextNode(c.caption));

      const actions = el('div', 'agent-actions');
      const dlBtn = el('button', 'btn btn-outline-primary', 'Baixar Story PNG');
      dlBtn.type = 'button';
      dlBtn.onclick = () => renderStoryPng(c);

      const vidBtn = el('button', 'btn btn-outline-primary', 'Gerar Vídeo Reel');
      vidBtn.type = 'button';
      vidBtn.onclick = () => renderReelVideo(c, vidBtn);

      const copyBtn = el('button', 'btn btn-outline-secondary', 'Copiar legenda');
      copyBtn.type = 'button';
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(c.caption);
        $('cr-status').textContent = 'Legenda copiada!';
      };

      const appBtn = el('button', 'btn btn-primary', c.status === 'approved' ? 'Marcar publicado' : 'Aprovar');
      appBtn.type = 'button';
      appBtn.disabled = busy || c.status === 'published';
      appBtn.onclick = () => updateStatus(c.id, c.status === 'approved' ? 'published' : 'approved');

      const pubLink = el('a', 'btn btn-outline-primary', 'Testar / Preview 9:16');
      pubLink.href = `/admin/publicacao?creative=${encodeURIComponent(c.id)}`;

      const winBtn = el('button', 'btn btn-outline-secondary', '★ Marcar Sucesso');
      winBtn.type = 'button';
      winBtn.onclick = () => saveBenchmark({
        source: 'internal',
        title: c.title,
        durationSeconds: c.reelScript?.durationSeconds || 15,
        triggerType: c.reelScript?.triggerType || 'custo_beneficio',
        winningHook: c.reelScript?.triggerHook || c.story_headline,
      });

      actions.append(pubLink, dlBtn, vidBtn, copyBtn, winBtn, appBtn);
      card.append(head, title, info, scriptBox, capBox, actions);
      list.append(card);
    }
  }

  async function updateStatus(id, status) {
    if (busy) return;
    busy = true;
    try {
      const r = await fetch('/admin/team-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'creative_status', id, status }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Erro ao atualizar status.');
      render(data);
      $('cr-status').textContent = 'Status do criativo atualizado.';
    } catch (e) {
      $('cr-status').textContent = e.message;
    } finally {
      busy = false;
    }
  }

  async function requestCreative(requesterId, pilot = false) {
    if (busy) return;
    busy = true;
    $('cr-status').textContent = 'Maya está produzindo Story + Reel com duração e gatilho…';
    try {
      const r = await fetch('/admin/team-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'creative_demand',
          requesterId,
          pilot,
          durationSeconds: Number($('cr-duration')?.value || 0),
          triggerType: $('cr-trigger')?.value || '',
          accentColor: $('cr-color')?.value || '',
          marketingGoal: $('cr-goal')?.value || 'conversao',
          hypothesis: $('cr-hypothesis')?.value?.trim() || '',
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Falha ao gerar criativo.');
      render(data);
      $('cr-status').textContent = data.creativeResult?.reused
        ? `Rascunho existente atualizado: ${data.creativeResult.title}`
        : `Criado para revisão: ${data.creativeResult?.title || 'pronto'}`;
    } catch (e) {
      $('cr-status').textContent = e.message;
    } finally {
      busy = false;
    }
  }

  async function load() {
    try {
      const r = await fetch('/admin/team-data', { cache: 'no-store' });
      const data = await r.json();
      if (r.ok) render(data);
    } catch {}
  }

  async function saveBenchmark(benchmark) {
    if (busy) return;
    busy = true;
    $('cr-status').textContent = 'Salvando referência na memória da Maya…';
    try {
      const r = await fetch('/admin/team-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'creative_benchmark_add', benchmark }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Falha ao salvar referência.');
      render(data);
      $('cr-status').textContent = `Maya aprendeu com "${data.benchmark?.title || 'referência'}"!`;
    } catch (e) {
      $('cr-status').textContent = e.message;
    } finally {
      busy = false;
    }
  }

  $('cr-pilot').onclick = () => requestCreative('researcher', true);
  if ($('cr-seo-btn')) {
    $('cr-seo-btn').onclick = async () => {
      if (busy) return;
      busy = true;
      $('cr-status').textContent = 'Beatriz & Lívia estão gerando Guia Comparativo SEO…';
      try {
        const r = await fetch('/admin/team-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'seo_guide_generate' }),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error || 'Falha ao gerar guia SEO.');
        render(data);
        $('cr-status').textContent = `Guia SEO publicado em /guia?slug=${data.guide?.slug || ''}`;
      } catch (e) {
        $('cr-status').textContent = e.message;
      } finally {
        busy = false;
      }
    };
  }
  if ($('cr-ab-btn')) {
    $('cr-ab-btn').onclick = () => requestCreative('analyst', false);
  }
  if ($('bm-save-btn')) {
    $('bm-save-btn').onclick = async () => {
      const title = $('bm-title')?.value?.trim();
      if (!title) {
        $('cr-status').textContent = 'Informe o título do post vencedor para ensinar à Maya.';
        return;
      }
      await saveBenchmark({
        source: 'external',
        title,
        winningHook: $('bm-hook')?.value?.trim() || '',
        url: $('bm-url')?.value?.trim() || '',
        triggerType: $('bm-trigger')?.value || 'curiosidade',
        durationSeconds: 15,
      });
      if ($('bm-title')) $('bm-title').value = '';
      if ($('bm-hook')) $('bm-hook').value = '';
      if ($('bm-url')) $('bm-url').value = '';
    };
  }
  document.querySelectorAll('.cr-req-btn').forEach((b) => {
    b.onclick = () => requestCreative(b.dataset.req || 'researcher', false);
  });
  load();
})();
