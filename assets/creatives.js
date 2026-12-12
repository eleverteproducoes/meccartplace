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
      const appBtn = el('button', 'btn btn-primary', c.status === 'approved' ? 'Marcar publicado' : 'Aprovar');
      appBtn.type = 'button';
      appBtn.disabled = busy || ['published', 'archived'].includes(c.status);
      appBtn.onclick = () => updateStatus(c.id, c.updated_at, c.status === 'approved' ? 'published' : 'approved');

      const pubLink = el('a', 'btn btn-outline-primary', 'Simular e exportar');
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

      actions.append(pubLink, winBtn, appBtn);
      card.append(head, title, info, scriptBox, capBox, actions);
      list.append(card);
    }
  }

  async function updateStatus(id, version, status) {
    if (busy) return;
    busy = true;
    try {
      const r = await fetch('/admin/team-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'creative_status', id, version, status }),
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
