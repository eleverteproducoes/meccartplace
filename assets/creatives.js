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
    paused_offer: ['Pausado · verificar oferta', 'warning'],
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
      const remove = el('button','btn btn-outline-danger btn-sm','Excluir referência');
      remove.type='button';
      remove.onclick=()=>{
        if (!busy && confirm('Excluir permanentemente a referência “'+b.title+'” da memória da Maya?'))
          updateStatus(b.id,b.created_at,'remove_reference');
      };
      badge.append(remove);
      bmBox.append(badge);
    }
  }

  function renderEpcBar(data) {
    const bar = $('cr-epc-bar');
    if (!bar) return;
    bar.replaceChildren();
    const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    const epc = data.epc;
    if (epc) {
      bar.append(
        el('span', 'council-badge', `Cliques atribuídos (30d): ${epc.totalClicks}`),
        el('span', 'council-badge', `Comissões recebidas e vinculadas (30d): ${money.format(epc.totalIncomeCents / 100)}`),
        el('span', 'council-badge', epc.overallEpcCents == null
          ? 'Comissão por clique: sem cliques atribuídos'
          : `Comissão por clique no período: ${money.format(epc.overallEpcCents / 100)}`)
      );
    } else {
      bar.append(el('span', 'council-badge', 'Métricas de campanha indisponíveis'));
    }
    bar.append(
      el('span', 'council-badge', `Cadastros de alerta anteriores: ${data.priceAlertsCount || 0}`),
      el('span', 'council-badge', `Guias SEO (/guia): ${(data.seoGuides || []).length}`)
    );
  }

  function renderRequests(data) {
    const box = $('cr-requests');
    if (!box) return;
    box.replaceChildren();
    const reqs = data.creativeRequests || [];
    if (!reqs.length) {
      box.append(el('p', 'hint', 'Nenhum pedido agrupado na fila no momento.'));
      return;
    }
    for (const r of reqs) {
      const card = el('article', 'agent-card');
      const head = el('div', 'feed-meta');
      const authors = (r.contributorAgents || []).map(a => reqNames[a] || a).join(' + ') || 'Agente';
      head.append(
        el('strong', '', r.productName || r.product_id),
        el('span', 'council-badge', `${r.channel} · ${r.format} · ${r.goal}`),
        el('span', 'feed-status', r.status === 'prepared' ? 'Preparado pela Maya' : 'Aberto')
      );
      const reason = el('p', 'feed-detail', `Motivo: ${r.reason} · Solicitantes (${(r.contributors || []).length}): ${authors}`);
      const evText = (r.contributors || []).map(c => `${reqNames[c.agent_id] || c.agent_id}: ${c.evidence}`).join(' | ');
      const ev = el('p', 'hint', `Evidências: ${evText || 'Sem evidência adicional'}${r.hypothesis ? ` · Hipótese: ${r.hypothesis}` : ''}`);
      card.append(head, reason, ev);
      if (r.offerWarning) {
        const warn = el('p', 'feed-detail', `⚠ ${r.offerWarning}`);
        card.append(warn);
      } else if (r.offerPriceLabel) {
        card.append(el('p', 'hint', `Oferta conferida: ${r.offerPriceLabel}`));
      }
      box.append(card);
    }
  }

  function render(data) {
    renderRequests(data);
    renderEpcBar(data);
    renderBenchmarks(data);
    const list = $('cr-list');
    list.replaceChildren();
    let items=data.creatives||[];
    const q=new URLSearchParams(location.search), exact=location.origin==='https://feature-control-theme.meccartplace.pages.dev'&&q.has('creative')&&q.has('versao');
    if(exact){items=items.filter(x=>x.id===q.get('creative')&&String(x.updated_at)===q.get('versao'));if(!items.length){list.append(el('p','hint','A versão solicitada mudou ou está indisponível. Nenhum outro criativo foi aberto.'));return}}

    if (!items.length) {
      const empty = el('div', 'admin-empty');
      const pilot = el('button', 'btn btn-outline-primary', 'Gerar piloto Lattafa Asad');
      pilot.type = 'button';
      pilot.onclick = () => $('cr-pilot').click();
      empty.append(el('p', '', 'Nenhum criativo criado.'), pilot);
      list.append(empty);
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
      const preview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
      const needsHuman=preview&&c.status==='approved'&&c.humanReceipt!==true;
      const appBtn = el('button', 'btn btn-primary', needsHuman?'Reaprovar versão exata':c.status === 'approved' ? (preview?'Sala de Publicação':'Marcar publicado') : 'Aprovar');
      appBtn.type = 'button';
      appBtn.disabled = busy || ['published', 'archived', 'paused_offer'].includes(c.status);
      appBtn.onclick = () => {
        if(preview&&c.status==='approved'&&!needsHuman){location.href='/admin/publicacao?creative='+encodeURIComponent(c.id)+'&versao='+encodeURIComponent(c.updated_at)+'#editar-criativo';return;}
        if(preview&&!confirm((needsHuman?'Reaprovar':'Aprovar')+' esta versão de “'+c.title+'”? Nenhum envio será feito.'))return;
        updateStatus(c.id, c.updated_at, c.status === 'approved'&&!needsHuman ? 'published' : 'approved');
      };

      const inEditor = Boolean(c.reelScript?.videoPlan);
      const pubLink = el('a', 'btn btn-outline-primary', preview?(inEditor?'Editar / prévia':'Simular / prévia'):(inEditor ? 'Editar e exportar vídeo' : 'Simular e exportar'));
      pubLink.href = inEditor ? `/admin/criativos?video=${encodeURIComponent(c.id)}#editor-video` : `/admin/publicacao?creative=${encodeURIComponent(c.id)}`;

      const winBtn = el('button', 'btn btn-outline-secondary', '★ Marcar Sucesso');
      winBtn.type = 'button';
      winBtn.onclick = () => saveBenchmark({
        source: 'internal',
        title: c.title,
        durationSeconds: c.reelScript?.durationSeconds || 15,
        triggerType: c.reelScript?.triggerType || 'custo_beneficio',
        winningHook: c.reelScript?.triggerHook || c.story_headline,
      });

      const remove = el('button','btn btn-outline-danger','Excluir do painel');
      remove.type='button';
      remove.onclick=()=>{
        if (!busy && confirm('Arquivar “'+c.title+'” e cancelar seus agendamentos pendentes? Publicações externas serão preservadas.'))
          updateStatus(c.id,c.updated_at,'archived');
      };
      actions.append(pubLink, winBtn, appBtn, remove);
      card.append(head,title,info);if(needsHuman)card.append(el('p','hint','Aprovação histórica sem recibo da versão atual. Reaprovação humana obrigatória antes de exportar ou publicar.'));card.append(scriptBox,capBox,actions);
      list.append(card);
    }
  }

  async function updateStatus(id, version, status) {
    if (busy) return;
    busy = true;
    window.adminFeedback.set('cr-status', 'Atualizando revisão…', 'loading');
    try {
      const r = await fetch('/admin/team-data?scope=creatives', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(status==='remove_reference'
          ? {action:'creative_benchmark_remove',id,createdAt:version}
          : { action: 'creative_status', id, version, status,...(location.origin==='https://feature-control-theme.meccartplace.pages.dev'?{confirmed:true}:{}) }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Erro ao atualizar status.');
      busy = false;
      if(location.origin==='https://feature-control-theme.meccartplace.pages.dev'&&status==='approved'){
       const url=new URL(location.href),approved=data.creatives?.find(x=>x.id===id&&x.status==='approved'&&x.humanReceipt===true);
       if(url.searchParams.get('creative')===id&&approved){url.searchParams.set('versao',approved.updated_at);history.replaceState(null,'',url);}
      }
      render(data);
      window.adminFeedback.set('cr-status', status==='archived' ? 'Criativo arquivado no painel.' : status==='remove_reference' ? 'Referência excluída.' : status === 'approved' ? (location.origin==='https://feature-control-theme.meccartplace.pages.dev'&&(data.creatives||[]).some(x=>x.id===id&&x.humanReceipt===true)?'Recibo humano confirmado. Criativo aprovado, não publicado.':location.origin==='https://feature-control-theme.meccartplace.pages.dev'?'Recibo humano não confirmado. Atualize a lista antes de exportar.':'Criativo aprovado.') : 'Publicação manual registrada.', 'success');
    } catch (e) {
      window.adminFeedback.set('cr-status', e.message, 'error');
    } finally {
      busy = false;
    }
  }

  async function requestCreative(requesterId, pilot = false) {
    if (busy) return;
    busy = true;
    window.adminFeedback.set('cr-status', 'Maya está produzindo Story + Reel com duração e gatilho…', 'loading');
    try {
      const r = await fetch('/admin/team-data?scope=creatives', {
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
      busy = false;
      render(data);
      window.adminWorkspace?.show('criativos-salvos', { scroll: true });
      window.adminFeedback.set('cr-status', data.creativeResult?.reused
        ? `Rascunho atualizado: ${data.creativeResult.title}`
        : `Criado para revisão: ${data.creativeResult?.title || 'pronto'}`, 'success');
    } catch (e) {
      window.adminFeedback.set('cr-status', e.message, 'error');
    } finally {
      busy = false;
    }
  }

  async function load() {
    window.adminFeedback.set('cr-status', 'Buscando criativos…', 'loading');
    const clearSkeleton = window.adminFeedback.skeleton('cr-list');
    try {
      const r = await fetch('/admin/team-data?scope=creatives', { cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Falha ao carregar criativos.');
      render(data);
      window.adminFeedback.set('cr-status', '');
    } catch (e) {
      window.adminFeedback.set('cr-status', e.message);
    } finally {
      clearSkeleton();
    }
  }

  async function saveBenchmark(benchmark) {
    if (busy) return;
    busy = true;
    window.adminFeedback.set('cr-status', 'Salvando referência na memória da Maya…', 'loading');
    try {
      const r = await fetch('/admin/team-data?scope=creatives', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'creative_benchmark_add', benchmark }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Falha ao salvar referência.');
      busy = false;
      render(data);
      window.adminFeedback.set('cr-status', `Maya aprendeu com "${data.benchmark?.title || 'referência'}"!`, 'success');
      return true;
    } catch (e) {
      window.adminFeedback.set('cr-status', e.message, 'error');
    } finally {
      busy = false;
    }
  }

  $('cr-pilot').onclick = () => requestCreative('researcher', true);
  if ($('cr-seo-btn')) {
    $('cr-seo-btn').onclick = async () => {
      if (busy) return;
      busy = true;
      window.adminFeedback.set('cr-status', 'Beatriz & Lívia estão gerando Guia Comparativo SEO…', 'loading');
      try {
        const r = await fetch('/admin/team-data?scope=creatives', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'seo_guide_generate' }),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error || 'Falha ao gerar guia SEO.');
        busy = false;
        render(data);
        window.adminFeedback.set('cr-status', 'Guia preparado. Abra Revisões & Aprovações para conferir.', 'success');
      } catch (e) {
        window.adminFeedback.set('cr-status', e.message, 'error');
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
      const saved = await saveBenchmark({
        source: 'external',
        title,
        winningHook: $('bm-hook')?.value?.trim() || '',
        url: $('bm-url')?.value?.trim() || '',
        triggerType: $('bm-trigger')?.value || 'curiosidade',
        durationSeconds: 15,
      });
      if (!saved) return;
      if ($('bm-title')) $('bm-title').value = '';
      if ($('bm-hook')) $('bm-hook').value = '';
      if ($('bm-url')) $('bm-url').value = '';
    };
  }
  document.querySelectorAll('.cr-req-btn').forEach((b) => {
    b.onclick = () => requestCreative(b.dataset.req || 'researcher', false);
  });
  document.addEventListener('maya-video-saved', load);
  load();
})();
