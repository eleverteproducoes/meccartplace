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
      while (performance.now() - start < totalMs) {
        const elapsed = performance.now() - start;
        const idx = Math.min(scenes.length - 1, Math.floor((elapsed / totalMs) * scenes.length));
        const sc = scenes[idx];
        const zoom = 1 + ((elapsed % 3000) / 3000) * 0.08;

        ctx.fillStyle = '#121318';
        ctx.fillRect(0, 0, 720, 1280);
        if (loadedImg) {
          ctx.save();
          ctx.translate(360, 470);
          ctx.scale(zoom, zoom);
          ctx.drawImage(loadedImg, -270, -270, 540, 540);
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(18,19,24,0.82)';
        ctx.fillRect(40, 820, 640, 220);
        ctx.fillStyle = '#d6b66b';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText('MECCARTPLACE', 70, 868);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(String(sc.screenText || c.story_headline || '').slice(0, 34), 70, 930);
        if (c.price_label) {
          ctx.fillStyle = '#10b981';
          ctx.font = 'bold 28px sans-serif';
          ctx.fillText(c.price_label, 70, 985);
        }
        ctx.fillStyle = '#a1a7b3';
        ctx.font = '18px sans-serif';
        ctx.fillText('Divulgação de link de afiliado · Confira no Story/Vitrine', 70, 1180);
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

  function render(data) {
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
          const row = el('p', 'feed-detail', `${sc.time || ''} — Tela: "${sc.screenText || ''}" | Cena: ${sc.visual || ''} | Fala: ${sc.voice || ''}`);
          row.style.marginTop = '4px';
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

      actions.append(pubLink, dlBtn, vidBtn, copyBtn, appBtn);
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

  $('cr-pilot').onclick = () => requestCreative('researcher', true);
  document.querySelectorAll('.cr-req-btn').forEach((b) => {
    b.onclick = () => requestCreative(b.dataset.req || 'researcher', false);
  });
  load();
})();
