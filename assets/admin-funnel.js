(() => {
  const root = document.getElementById('funil-operacional');
  if (!root) return;
  const summaryEl = document.getElementById('funnel-summary');
  const commandPreview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
  const refreshBtn = document.getElementById('funnel-refresh');

  function setStep(num, state, badgeText, detailText) {
    const step = root.querySelector('[data-funnel-step="' + num + '"]');
    if (!step) return;
    step.dataset.state = state;
    const badge = step.querySelector('.funnel-badge');
    const detail = step.querySelector('.funnel-detail');
    if (badge) {
      badge.className = 'funnel-badge status-badge ' + (
        state === 'ok' ? 'status-badge--approved' :
        state === 'warn' ? 'status-badge--review' : 'status-badge--insufficient'
      );
      badge.textContent = badgeText;
    }
    if (detail && detailText) detail.textContent = detailText;
  }

  async function safeJson(url,force=false) {
    try {
      if(commandPreview&&url==='/admin/operator-data'){const {operatorSnapshot}=await import('./operator-snapshot.js');return await operatorSnapshot({force});}
      const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }

  async function updateFunnel(force=false) {
    if (refreshBtn) refreshBtn.disabled = true;
    if (summaryEl) summaryEl.textContent = 'Sincronizando etapas do funil…';

    const [offersData, alertsData, opData] = await Promise.all([
      commandPreview?Promise.resolve(null):safeJson('/api/offers'),
      safeJson('/admin/review-data?alerts'),
      safeJson('/admin/operator-data',force)
    ]);

    if(commandPreview){
      const offerStage=opData?.pipeline?.find(x=>x.key==='verified_offers');
      const confirmedState=offerStage?.status;
      if(!offerStage||confirmedState==='unavailable')setStep(1,'warn','Indisponível','Não foi possível consultar a saúde das ofertas.');
      else setStep(1,confirmedState==='ok'?'ok':'warn',offerStage.state||'Conferir oferta',offerStage.blocker||'Registro consultado; não substitui validação comercial.');
      setStep(2,'idle','Revisar evidências','A existência de preços não comprova um parecer de IA.');
      const alerts=Array.isArray(alertsData?.alerts)?alertsData.alerts:null;
      const reviews=opData?.reviews;
      if(!alerts||!reviews)setStep(3,'warn','Consulta parcial','Não foi possível confirmar todas as pendências. Abra a Central de Aprovações.');
      else setStep(3,'warn',reviews.total+' proposta(s) consultada(s)',alerts.length+' ocorrência(s) de agentes. O Conselho e o humano ainda devem revisar a versão exata.');
      setStep(4,'idle','Conferência obrigatória','Aptidão de publicação depende da revisão, vínculo e evidência da versão exata. Abra a Sala de Publicação.');
      if(summaryEl)summaryEl.textContent='Acompanhamento de evidências · nenhuma etapa libera publicação automaticamente.';
      if(refreshBtn)refreshBtn.disabled=false;
      return;
    }

    const offersList = offersData?.offers ? Object.values(offersData.offers) : [];
    const validOffers = offersList.filter(o => o && Number.isFinite(o.price) && typeof o.link === 'string' && o.link.startsWith('https://')).length;

    if (validOffers > 0) {
      setStep(1, 'ok', validOffers + ' ativa(s)', validOffers + ' oferta(s) com preço e link válidos no D1.');
    } else {
      setStep(1, 'warn', 'Aguardando coleta', 'Nenhuma oferta validada ainda neste ciclo (até 3 refs / 6h).');
    }

    const stages = Array.isArray(opData?.pipeline) ? opData.pipeline : [];
    const readyStages = stages.filter(s => s.status === 'ok' || s.ready).length;
    setStep(2, validOffers > 0 ? 'ok' : 'idle', 'Busca paga: OFF',
      validOffers > 0 ? 'Histórico D1 disponível para parecer JSON do Gemini.' : 'Aguardando registros no D1 para avaliar sem busca paga.');

    const alerts = Array.isArray(alertsData?.alerts) ? alertsData.alerts : [];
    if (alerts.length > 0) {
      setStep(3, 'warn', alerts.length + ' pendência(s)', 'Há ' + alerts.length + ' alerta(s) ou item(ns) aguardando decisão do Conselho.');
    } else {
      setStep(3, validOffers > 0 ? 'ok' : 'idle', validOffers > 0 ? 'Sem bloqueios' : 'Em espera',
        validOffers > 0 ? 'Nenhum bloqueio ativo no Conselho para as ofertas atuais.' : 'Libera revisão após validação de preço e parecer.');
    }

    const canPublish = validOffers > 0 && alerts.length === 0;
    setStep(4, canPublish ? 'ok' : 'idle', canPublish ? 'Liberado' : 'Aguardando 1–3',
      canPublish ? 'Etapas anteriores verdes. Pronto para criativos e publicação.' : 'Conclua coleta, parecer e Conselho antes de publicar.');

    if (summaryEl) {
      const done = [validOffers > 0, validOffers > 0, validOffers > 0 && alerts.length === 0, canPublish].filter(Boolean).length;
      summaryEl.textContent = done + ' de 4 etapas prontas' + (readyStages ? ' · ' + readyStages + ' estágio(s) operacionais ativos' : '');
    }
    if (refreshBtn) refreshBtn.disabled = false;
  }

  if (refreshBtn) refreshBtn.addEventListener('click', ()=>updateFunnel(true));
  updateFunnel();
})();
