(() => {
  const root = document.getElementById('funil-operacional');
  if (!root) return;
  const summaryEl = document.getElementById('funnel-summary');
  const refreshBtn = document.getElementById('funnel-refresh');
  const quick=document.getElementById('command-quick');
  let quickFlight=null,lastQuickCheck=0;

  function setStep(num, state, badgeText, detailText) {
    const step = root.querySelector('[data-funnel-step="' + num + '"]');
    if (!step) return;
    step.dataset.state = state;
    const badge = step.querySelector('.funnel-badge');
    const detail = step.querySelector('.funnel-detail')||document.getElementById('funnel-note-'+num);
    if (badge) {
      if(quick)badge.dataset.cleanTone=({ok:'ready',warn:'pending',blocked:'blocked',idle:'waiting'})[state]||'waiting';
      else badge.className='funnel-badge status-badge '+(state==='ok'?'status-badge--approved':state==='warn'?'status-badge--review':'status-badge--insufficient');
      badge.textContent = badgeText;
    }
    if (detail && detailText) detail.textContent = detailText;
  }

  async function safeJson(url) {
    try {
      const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }

  function renderQuick(key,count,detail){
    const card=quick.querySelector('[data-quick-action="'+key+'"]');
    const number=card.querySelector('[data-quick-count]');
    number.textContent=count===null?'—':String(count);
    number.dataset.state=count===null?'unavailable':'checked';
    number.setAttribute('aria-label',count===null?'Consulta indisponível':String(count));
    const badge=card.querySelector('[data-quick-state]');
    const empty=count===0&&key!=='publication';
    const tone=count===null?'blocked':empty?'ready':count===0?'waiting':key==='council'?'blocked':key==='publication'?'ready':'pending';
    card.toggleAttribute('data-quick-empty',empty);
    if(badge){
      badge.dataset.cleanTone=tone;
      badge.textContent=count===null?'Indisponível':empty?'Sem pendências':count===0?'Aguardando':key==='publication'?'Pronto':key==='council'?'Bloqueio':'Pendente';
    }
    card.querySelector('[data-quick-detail]').textContent=detail;
  }

  async function checkQuick(force=false){
    if(!quick)return null;
    if(quickFlight)return quickFlight;
    if(!force&&Date.now()-lastQuickCheck<15000)return null;
    lastQuickCheck=Date.now();
    quickFlight=Promise.all([
      safeJson('/admin/erp-data').then(data=>{
        const pending=Array.isArray(data?.decisions)?data.decisions.filter(d=>d?.department==='pricing'&&d.outcome_status==='pending').length:null;
        renderQuick('prices',pending,pending===null?'Contagem indisponível. Consulte o lote no ERP.':
          'Abrir lote · últimos 30 registros do ERP');
        return pending;
      }),
      safeJson('/admin/council-action-data').then(data=>{
        const holds=Array.isArray(data?.items)?data.items.flatMap(item=>Array.isArray(item?.actions)?item.actions:[]).filter(a=>a?.status==='hold').length:null;
        renderQuick('council',holds,holds===null?'Contagem indisponível. Abra a fila do Conselho.':
          'Abrir fila do Conselho');
        return holds;
      }),
      safeJson('/admin/review-publication').then(data=>{
        const ready=Array.isArray(data?.items)?new Set(data.items.filter(row=>row?.state==='ready'&&row.id).map(row=>row.id)).size:null;
        renderQuick('publication',ready,ready===null?'Contagem indisponível. Confira os materiais na Sala.':
          'Escolher peça e canal · WhatsApp');
        return ready;
      }),
    ]).finally(()=>{quickFlight=null;});
    return quickFlight;
  }

  async function updateFunnel() {
    if (refreshBtn) refreshBtn.disabled = true;
    if (summaryEl) summaryEl.textContent = 'Sincronizando etapas do funil…';

    const [offersData, alertsData, opData, shortcuts] = await Promise.all([
      safeJson('/api/offers'),
      safeJson('/admin/review-data?alerts'),
      safeJson('/admin/operator-data'),
      checkQuick(true)
    ]);

    const offersList = offersData?.offers ? Object.values(offersData.offers) : [];
    const validOffers = offersList.filter(o => o && Number.isFinite(o.price) && typeof o.link === 'string' && o.link.startsWith('https://')).length;

    if(quick&&!offersData?.offers){
      setStep(1,'blocked','Indisponível','Não foi possível consultar as ofertas.');
    } else if (validOffers > 0) {
      setStep(1, 'ok', validOffers + ' ativa(s)', validOffers + ' oferta(s) com preço e link válidos no D1.');
    } else {
      setStep(1, quick?'idle':'warn', quick?'Aguardando':'Aguardando coleta', 'Nenhuma oferta validada ainda neste ciclo (até 3 refs / 6h).');
    }

    const stages = Array.isArray(opData?.pipeline) ? opData.pipeline : [];
    const readyStages = stages.filter(s => s.status === 'ok' || s.ready).length;
    setStep(2, validOffers > 0 ? 'ok' : 'idle', quick?(validOffers>0?'Base disponível':'Aguardando'):'Busca paga: OFF',
      validOffers > 0 ? 'Histórico D1 disponível para parecer JSON do Gemini.' : 'Aguardando registros no D1 para avaliar sem busca paga.');

    const alerts = Array.isArray(alertsData?.alerts) ? alertsData.alerts : [];
    if (alerts.length > 0) {
      setStep(3, 'warn', alerts.length + ' pendência(s)', 'Há ' + alerts.length + ' alerta(s) ou item(ns) aguardando decisão do Conselho.');
    } else {
      setStep(3, validOffers > 0 ? 'ok' : 'idle', validOffers > 0 ? 'Sem bloqueios' : 'Em espera',
        validOffers > 0 ? 'Nenhum bloqueio ativo no Conselho para as ofertas atuais.' : 'Libera revisão após validação de preço e parecer.');
    }

    const holds=shortcuts?.[1], ready=shortcuts?.[2];
    if(quick){
      if(holds===null)setStep(3,'blocked','Indisponível','Abra a fila do Conselho para conferir.');
      else if(holds>0)setStep(3,'blocked',holds+' bloqueio(s)','Abra a fila para conferir cada pendência.');
      else setStep(3,'ok','Sem bloqueios','Isso não substitui a aprovação de cada proposta.');
    }
    const canPublish = quick ? ready>0 : validOffers > 0 && alerts.length === 0;
    if(quick)setStep(4,ready===null?'blocked':canPublish?'ok':'idle',ready===null?'Indisponível':canPublish?ready+' liberada(s)':'Aguardando',
      canPublish?'Abra a Sala e escolha o canal da peça aprovada.':'Confira a situação da peça na Sala de Publicação.');
    else setStep(4, canPublish ? 'ok' : 'idle', canPublish ? 'Liberado' : 'Aguardando 1–3',
      canPublish ? 'Etapas anteriores verdes. Pronto para criativos e publicação.' : 'Conclua coleta, parecer e Conselho antes de publicar.');

    if (summaryEl) {
      const done = [validOffers > 0, validOffers > 0, quick ? holds===0 : validOffers > 0 && alerts.length === 0, canPublish].filter(Boolean).length;
      summaryEl.textContent = quick ? done+' de 4 etapas em dia' : done + ' de 4 etapas prontas' + (readyStages ? ' · ' + readyStages + ' estágio(s) operacionais ativos' : '');
    }
    if (refreshBtn) refreshBtn.disabled = false;
  }

  if (refreshBtn) refreshBtn.addEventListener('click', updateFunnel);
  updateFunnel();
})();
