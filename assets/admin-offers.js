import { evidencePanel, offerEvidence, registeredEvidence, routinePreview } from './routine-evidence.js';
const routine=routinePreview();
const button = document.getElementById('check-offers');
const refreshCompare = document.getElementById('refresh-compare');
const status = document.getElementById('offer-status');
const compareStatus = document.getElementById('offer-compare-status');
const compareList = document.getElementById('offer-compare-list');
const rows = document.getElementById('offer-rows');
const query = new URLSearchParams(location.search);
const rawFocus = query.get('produto') || '';
const focusProduct = document.getElementById('offer-desk-context') && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(rawFocus) ? rawFocus : '';
if (focusProduct && query.get('origem')==='acoes') document.getElementById('offer-desk-context').hidden=false;
if (focusProduct) document.getElementById('offer-clear-focus').hidden=false;
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const SOURCE_LABELS = {
  magalu: 'Magalu',
  facebook: 'Facebook / Meta',
  mercadolivre: 'Mercado Livre',
  manual: 'Conferência manual',
  official: 'Monitor oficial',
};

function parseReaisToCents(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, '').replace(/^R\$/i, '');
  if (!cleaned) return 0;
  const normalized = cleaned.includes(',') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

function safeHttps(url) {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url) ? url : '';
}

function renderCompare(offers,erp=[]) {
  if (!compareList) return;
  compareList.replaceChildren();
  if (focusProduct) {
    const context = document.getElementById('offer-desk-label');
    offers = offers.filter(item=>item.id===focusProduct);
    context.textContent=offers[0]?'Produto em foco: '+offers[0].name:'Produto indisponível ou não encontrado.';
    if (!offers.length) {
      compareStatus.textContent='Não encontrei esse produto na lista de ofertas ativas.';
      return;
    }
  }
  let withCompare = 0;

  for (const item of offers) {
    const card = document.createElement('article');
    card.className = 'card panel' + (routine ? ' clean-card' : '');

    const head = document.createElement('div');
    head.className = routine ? 'clean-card-top' : 'panel-header';
    const title = document.createElement('h3');
    title.textContent = item.name || item.id;
    head.append(title);

    const badge = document.createElement('span');
    const verified = routine?(Number.isSafeInteger(item.amount)&&item.amount>0?item.amount:0):item.amount || item.price;
    const review = item.cloudReview;
    if(routine){
      const states={cross_store:['Comparação disponível','ready'],history_only:['Histórico disponível','ready'],
        insufficient:['Dados insuficientes','waiting'],unavailable:['Comparação indisponível','blocked']};
      const [label,tone]=states[review?.status]||(verified?['Preço registrado','ready']:['Sem preço recente','waiting']);
      badge.className='clean-badge';badge.dataset.cleanTone=tone;badge.textContent=label;
    }else{
      badge.className = 'badge ' + (verified ? 'bg-success-lt text-success' : 'bg-warning-lt text-warning');
      badge.textContent = verified ? `${money.format(verified / 100)} (${SOURCE_LABELS[item.source] || item.source || 'Conferido'})` : 'Sem preço recente';
    }
    head.append(badge);
    card.append(head);
    const details=document.createElement('details');
    details.className='clean-card-details';
    const summary=document.createElement('summary');
    summary.textContent='Ver detalhes da cotação';
    details.append(summary);
    const detailBody=routine?details:card;
    if(routine){
      const priceRow=document.createElement('div');priceRow.className='clean-value-row';
      const value=document.createElement('strong');value.className='clean-card-value';
      value.textContent=verified?money.format(verified/100):'Preço não verificado';priceRow.append(value);
      // An historical delta may only describe the amount displayed if its exact quote is corroborated.
      const current=review?.current;
      const delta=review?.deltaCents;
      if(verified&&review?.status==='history_only'&&current?.referenceUrl===item.link&&
        current?.amount===verified&&current?.checkedAt===item.checkedAt&&Number.isSafeInteger(delta)){
        const change=document.createElement('p');change.className='clean-price-change';
        change.dataset.cleanTone=delta<0?'ready':delta>0?'blocked':'waiting';
        change.textContent=delta===0?'Igual à cotação anterior no mesmo anúncio':
          `${money.format(Math.abs(delta)/100)} ${delta<0?'abaixo':'acima'} da cotação anterior no mesmo anúncio`;
        priceRow.append(change);
      }
      card.append(priceRow);
      card.append(evidencePanel(offerEvidence(item,{amount:verified,link:item.link,source:item.source},erp)));
    }

    if (review) {
      const panel = document.createElement('div');
      panel.className = 'hint';
      const title = document.createElement('strong');
      const labels = { cross_store:'Recomendação para revisão', history_only:'Somente histórico do anúncio',
        insufficient:'Dados insuficientes', unavailable:'Comparador indisponível' };
      title.textContent = routine?'Evidência da comparação':labels[review.status] || 'Conferência automática';
      const reason = document.createElement('p');
      reason.textContent = review.reason;
      panel.append(title, reason);
      const observations = review.offers || [review.current, review.previous].filter(Boolean);
      for (const obs of observations) {
        const line = document.createElement('p');
        const date = new Date(obs.checkedAt).toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo' });
        line.textContent = [SOURCE_LABELS[obs.provider] || obs.provider, money.format(obs.amount / 100), obs.payment, date].filter(Boolean).join(' · ');
        const ref = safeHttps(obs.referenceUrl);
        if (ref) {
          const a = document.createElement('a');
          a.href = ref;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = 'Abrir fonte';
          line.append(document.createTextNode(' · '), a);
        }
        panel.append(line);
      }
      detailBody.append(panel);
    }

    const comp = item.comparison || { sources: [], bestSource: '', bestAmount: 0, spreadCents: 0 };
    const sources = Array.isArray(comp.sources) ? comp.sources : [];
    if (sources.length) withCompare++;

    const list = document.createElement('div');
    list.className = 'hint';
    if (!sources.length) {
      list.textContent = 'Nenhuma cotação registrada nos últimos 7 dias.';
    } else {
      list.append(document.createTextNode('Cotações registradas (podem ter condições diferentes):'));
      const ul = document.createElement('ul');
      ul.style.margin = '0';
      ul.style.paddingLeft = '18px';
      for (const s of sources) {
        const li = document.createElement('li');
        const label = document.createElement('strong');
        label.textContent = (SOURCE_LABELS[s.source] || s.label || s.source) + ': ';
        li.append(label, document.createTextNode(money.format(s.amount / 100) + ' '));
        const ref = safeHttps(s.referenceUrl);
        if (ref) {
          const a = document.createElement('a');
          a.href = ref;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = 'ver link';
          li.append(a);
        }
        if (s.note) li.append(document.createTextNode(' · ' + s.note));
        ul.append(li);
      }
      list.append(ul);

    }
    detailBody.append(list);
    const referenceStates = { available:'compatível com a cotação', changed:'preço mudou', gone:'anúncio não encontrado',
      unavailable:'indisponibilidade informada pelo anúncio', unknown:'inconclusiva', unsupported:'fonte sem suporte à verificação automática' };
    if (item.referenceChecks?.length) {
      const checks = document.createElement('ul');
      for (const check of item.referenceChecks) {
        const li = document.createElement('li');
        const date = new Date(check.checkedAt).toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo' });
        li.textContent = `${check.listing ? 'Anúncio da vitrine' : 'Referência comparativa'} · ${referenceStates[check.result] || 'inconclusiva'} · ${date}`;
        checks.append(li);
      }
      detailBody.append(checks);
    }
    const usage = document.createElement('p');
    usage.className = 'hint';
    usage.textContent = 'Só a cotação do anúncio da vitrine pode entrar nos criativos. Para vincular uma fonte, use o link exato da vitrine como referência.';
    detailBody.append(usage);

    const form = document.createElement('form');
    form.className = 'quick-actions';
    form.style.marginTop = '10px';
    form.style.marginBottom = '0';

    const srcSelect = document.createElement('select');
    srcSelect.className = 'form-select';
    srcSelect.setAttribute('aria-label', 'Fonte da cotação');
    for (const [val, label] of [['magalu', 'Magalu'], ['facebook', 'Facebook / Meta'], ['mercadolivre', 'Mercado Livre'], ['manual', 'Conferência manual']]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      srcSelect.append(opt);
    }

    const priceInput = document.createElement('input');
    priceInput.type = 'text';
    priceInput.className = 'form-control';
    priceInput.placeholder = 'Preço (ex: 149,90)';
    priceInput.required = true;

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'form-control';
    urlInput.placeholder = 'Link HTTPS do anúncio para comparar';
    urlInput.maxLength=500;
    urlInput.setAttribute('aria-label','Link HTTPS do anúncio para comparar');
    priceInput.setAttribute('aria-label','Preço do produto sem frete');

    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'form-control';
    noteInput.placeholder = 'Obs. (ex: cupom, anúncio)';
    noteInput.maxLength = 160;

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = 'Registrar preço';

    const msg = document.createElement('span');
    msg.className = 'hint';

    form.append(srcSelect, priceInput, urlInput, noteInput, submitBtn, msg);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const amount = parseReaisToCents(priceInput.value);
      if (!amount) {
        msg.textContent = 'Informe um preço válido.';
        return;
      }
      submitBtn.disabled = true;
      msg.textContent = 'Salvando…';
      try {
        const res = await fetch('/admin/offer-history?product=' + encodeURIComponent(item.id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: crypto.randomUUID(),
            amount,
            source: srcSelect.value,
            referenceUrl: urlInput.value.trim(),
            note: noteInput.value.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Error(data.error || 'Falha ao salvar');
        priceInput.value = '';
        noteInput.value = '';
        msg.textContent = 'Registrado!';
        await load();
      } catch (err) {
        msg.textContent = err.message || 'Erro ao salvar.';
      } finally {
        submitBtn.disabled = false;
      }
    });

    const historyButton = document.createElement('button');
    historyButton.type='button';
    historyButton.className='btn btn-outline-secondary mt-2';
    historyButton.textContent='Ver histórico de preços';
    historyButton.onclick=()=>{
      ph('product').value=item.id;
      window.adminWorkspace.show('historico-precos',{scroll:true});
    };
    const compareButton=document.createElement('button');
    compareButton.type='button';
    compareButton.className='btn btn-outline-primary mt-2';
    compareButton.textContent='Comparar com frete';
    compareButton.onclick=()=>document.dispatchEvent(new CustomEvent('compare-product',{detail:item.id}));
    if(routine){
      const actions=document.createElement('div');actions.className='clean-card-actions';
      const register=document.createElement('button');
      register.type='button';register.className='btn btn-primary';register.textContent='Registrar preço';
      const formBox=document.createElement('div');
      formBox.hidden=true;formBox.append(form);
      register.setAttribute('aria-expanded','false');
      formBox.id='offer-register-'+item.id;
      register.setAttribute('aria-controls',formBox.id);
      register.onclick=()=>{formBox.hidden=!formBox.hidden;register.setAttribute('aria-expanded',String(!formBox.hidden));if(!formBox.hidden)priceInput.focus();};
      compareButton.className='btn btn-outline-secondary';
      actions.append(register,compareButton);
      details.append(historyButton);
      card.append(actions,formBox,details);
    }else card.append(form,historyButton,compareButton);
    if (focusProduct && document.getElementById('fontes-alternativas')) {
      const alternate=document.createElement('a');
      alternate.className='btn btn-outline-secondary mt-2';
      alternate.href='#fontes-alternativas';
      alternate.textContent='Consultar fontes alternativas';
      detailBody.append(alternate);
    }
    compareList.append(card);
  }

  if (compareStatus) {
    compareStatus.textContent = routine
      ? (!offers.length?'Nenhuma oferta disponível.':withCompare===offers.length?'Cotações atualizadas.':`${withCompare} de ${offers.length} produtos com cotação recente.`)
      : `${withCompare}/${offers.length} produtos com cotação recente · ${new Date().toLocaleTimeString('pt-BR')}`;
    if(routine)compareStatus.dataset.cleanTone=offers.length&&withCompare===offers.length?'ready':'waiting';
  }
}

const CHECK_LABELS = { available: 'Coleta OK', changed: 'Preço alterado no anúncio', gone: 'Anúncio não encontrado', unavailable: 'Produto indisponível', unknown: 'Bloqueio ou página sem preço legível', unsupported: 'Domínio sem extrator automático' };

async function load() {
  if (button) button.disabled = true;
  if (refreshCompare) refreshCompare.disabled = true;
  if (status) status.textContent = 'Consultando…';
  try {
    const [s, o, h, erp] = await Promise.all([
      fetch('/admin/site', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw Error(); return r.json(); }),
      fetch('/api/offers', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => { if (!r.ok) throw Error(); return r.json(); }),
      fetch('/admin/offer-health', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : { offers: [], unavailable:true }).catch(() => ({ offers: [], unavailable:true })),
      routine?registeredEvidence({refresh:true}):[],
    ]);

    const selected=ph('product').value;
    const options=s.products.filter(p=>p.visible).map(p=>new Option(p.name,p.id,false,p.id===(focusProduct||selected)));
    ph('product').replaceChildren(...options);
    if(location.hash==='#historico-precos') fetchSeries();
    else ph('status').textContent=options.length?'Escolha o produto e o período.':'Nenhum produto visível.';
    const healthMap = new Map((h.offers || []).map(item => [item.id, item]));
    if (rows) rows.replaceChildren();
    let count = 0;

    for (const p of s.products || []) {
      if (!p.visible) continue;
      const official = o.offers?.[p.id];
      const health = healthMap.get(p.id);
      const latestSource = health?.comparison?.sources?.[0];
      const rawCents = routine?(health?.link===p.link&&Number.isSafeInteger(health.amount)&&health.amount>0?health.amount:0)
        :health?.amount || health?.price || latestSource?.amount || 0;
      const verifiedAmount = rawCents ? rawCents / 100 : (!routine&&official&&Number.isFinite(official.price)?official.price:0);
      const evidence=routine?offerEvidence(health,{amount:rawCents,link:p.link,source:health?.source},erp):null;
      const sourceLabel = health?.source
        ? (SOURCE_LABELS[health.source] || health.source)
        : (latestSource ? `${SOURCE_LABELS[latestSource.source] || latestSource.source} (ERP)` : (official ? 'Monitor oficial' : 'Pendente'));

      if (rows) {
        const latestCheck = Array.isArray(health?.referenceChecks) && health.referenceChecks.length
          ? (health.referenceChecks.find(c => c.listing) || health.referenceChecks[0])
          : null;
        const checkLabel = latestCheck
          ? `${CHECK_LABELS[latestCheck.result] || latestCheck.result}${latestCheck.streak > 1 ? ` (${latestCheck.streak}x)` : ''} · ${localTime.format(latestCheck.checkedAt)}`
          : (verifiedAmount ? 'Sem alerta recente' : 'Aguardando primeira coleta');
        const row = rows.insertRow();
        if(routine)row.classList.add('clean-offer-row');
        row.setAttribute('role','row');
        function column(label,value){
          const td=row.insertCell();td.setAttribute('role','cell');
          if(routine){
            const heading=document.createElement('span');
            heading.className='routine-card-label';heading.textContent=label;heading.setAttribute('aria-hidden','true');
            td.append(heading);
          }
          if(typeof value==='string')td.append(document.createTextNode(value));
          else if(value)td.append(value);
          return td;
        }
        column('Produto',p.name);
        const priceCell=column('Preço verificado',verifiedAmount?money.format(verifiedAmount):'Não verificado');
        if(routine)priceCell.classList.add('clean-card-value');
        column('Origem do preço',routine?(evidence.origin||'Não informada'):(verifiedAmount?sourceLabel:'Sem conferência recente'));
        if(routine){
          const badge=document.createElement('span');
          badge.className='routine-trust-badge';badge.dataset.state=evidence.trust?'known':'unknown';
          badge.textContent=evidence.trust||'Não confirmada';column('Confiança da loja',badge);
        }
        if(routine&&latestCheck){
          const details=document.createElement('details');details.className='clean-card-details';
          const summary=document.createElement('summary');const badge=document.createElement('span');badge.className='clean-badge';
          badge.textContent=CHECK_LABELS[latestCheck.result]||latestCheck.result;
          badge.dataset.cleanTone=latestCheck.result==='available'?'ready':latestCheck.result==='changed'?'pending':
            ['gone','unavailable'].includes(latestCheck.result)?'blocked':'waiting';
          summary.append(badge);
          details.append(summary,document.createTextNode(checkLabel));
          column('Status da coleta',details);
        }else column('Status da coleta',checkLabel);
        const cell = column('Oferta');
        cell.style.display = 'flex';
        cell.style.gap = '8px';
        cell.style.alignItems = 'center';
        cell.style.flexWrap = 'wrap';
        const link = routine?safeHttps(p.link):(safeHttps(official?.link)||safeHttps(p.link));
        if (link) {
          const a = document.createElement('a');
          a.href = link;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = 'Abrir oferta';
          if(routine)a.className='btn btn-outline-secondary btn-sm';
          cell.append(a);
          if (verifiedAmount) count++;
        } else {
          const span = document.createElement('span');
          span.textContent = 'Sem link válido';
          cell.append(span);
        }
        const collectBtn = document.createElement('button');
        collectBtn.type = 'button';
        collectBtn.className = routine?'btn btn-primary btn-sm':'btn btn-outline-secondary btn-sm';
        collectBtn.textContent = 'Coletar agora';
        collectBtn.onclick = async () => {
          collectBtn.disabled = true;
          collectBtn.textContent = 'Coletando…';
          if (status) status.textContent = `Coletando ${p.name}…`;
          try {
            const res = await fetch('/admin/offer-health', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ productId: p.id }),
            });
            const out = await res.json().catch(() => ({}));
            if (!res.ok) throw Error(out.error || 'Falha na coleta');
            const first = out.results?.[0];
            if (status) status.textContent = `${p.name}: ${CHECK_LABELS[first?.result] || first?.result || 'concluído'}`;
            await load();
            if(routine&&first&&status&&status.dataset.cleanTone!=='blocked'){
              status.textContent=`${p.name}: ${CHECK_LABELS[first.result] || first.result || 'coleta concluída'}`;
              status.dataset.cleanTone=first.result==='available'?'ready':first.result==='changed'?'pending':
                ['gone','unavailable'].includes(first.result)?'blocked':'waiting';
            }
          } catch (err) {
            if (status) { status.textContent = err.message || 'Erro ao coletar.'; if(routine)status.dataset.cleanTone='blocked'; }
            collectBtn.disabled = false;
            collectBtn.textContent = 'Coletar agora';
          }
        };
        if(routine){
          cell.classList.add('clean-card-actions');
          cell.insertBefore(collectBtn,cell.querySelector('a'));
        }else cell.append(collectBtn);
      }
    }

    if (status) {
      status.textContent = routine
        ? (count?`${count} ${count===1?'oferta com preço verificado':'ofertas com preço verificado'}.`:'Nenhuma oferta com preço verificado.')
        : `${count} ofertas conferidas · ${new Date().toLocaleTimeString('pt-BR')}`;
      if(routine)status.dataset.cleanTone=count?'ready':'waiting';
    }
    if(routine&&h.unavailable){
      const message='Não foi possível consultar as cotações. Tente atualizar.';
      for(const live of [status,compareStatus])if(live){live.textContent=message;live.dataset.cleanTone='blocked';}
      compareList?.replaceChildren();
    }else if (Array.isArray(h.offers)) renderCompare(h.offers,erp);
  } catch {
    if (!ph('product').value) ph('status').textContent='Não foi possível carregar os produtos. Tente atualizar.';
    if (rows) rows.replaceChildren();
    if (status) { status.textContent = 'Não foi possível consultar as ofertas.'; if(routine)status.dataset.cleanTone='blocked'; }
    if (compareStatus) compareStatus.textContent = 'Não foi possível carregar o comparativo.';
  } finally {
    if (button) button.disabled = false;
    if (refreshCompare) refreshCompare.disabled = false;
  }
}

if (button) button.addEventListener('click', load);
if (refreshCompare) refreshCompare.addEventListener('click', load);
const ph = key=>document.getElementById('ph-'+key);
const reais = value=>money.format(value/100);
const localTime = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
let series, requestNumber=0;
async function fetchSeries() {
  const product=ph('product').value;
  const number=++requestNumber;
  ph('data').hidden=true;
  series=null;
  ph('source').disabled=true;
  if(!product) return;
  ph('status').textContent='Consultando histórico…';
  try {
    const query=new URLSearchParams({product,days:ph('days').value});
    const response=await fetch('/admin/offer-history?'+query,{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error();
    const result=await response.json();
    if(number!==requestNumber)return;
    const previous=ph('source').value;
    const sources=[...new Set(result.rows.map(row=>row.source))];
    ph('source').replaceChildren(...sources.map(key=>new Option(SOURCE_LABELS[key]||key,key,false,key===previous)));
    if(!sources.length)ph('source').add(new Option('Sem cotações',''));
    ph('source').disabled=!sources.length;
    series=result;
    drawHistory();
  } catch {
    if(number===requestNumber)ph('status').textContent='Histórico indisponível. Tente atualizar.';
  }
}
function drawHistory(){
  if(!series)return;
  const values=series.rows.filter(r=>r.source===ph('source').value);
  ph('data').hidden=!values.length;
  if(!values.length){
    ph('status').textContent='Nenhuma cotação neste período para o link atual. Amplie o período ou registre uma cotação.';
    return;
  }
  const last=values[0],low=Math.min(...values.map(r=>r.low)),high=Math.max(...values.map(r=>r.high));
  const mean=Math.round(values.reduce((sum,r)=>sum+r.amount,0)/values.length);
  ph('status').textContent=values.length+' de '+series.days+' dias com registros · Última coleta em '+localTime.format(last.checked_at);
  ph('stats').replaceChildren();
  for(const [label,value] of [['Último preço',last.amount],['Média diária',mean],['Menor preço',low],['Maior preço',high]]){
    const box=document.createElement('div'), strong=document.createElement('strong');
    strong.className='d-block fs-2';
    strong.textContent=reais(value);
    box.append(label,strong);
    ph('stats').append(box);
  }
  const svg=(name,attrs)=>{
    const node=document.createElementNS('http://www.w3.org/2000/svg',name);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    return node;
  };
  const chart=svg('svg',{viewBox:'0 0 600 146',width:'100%',role:'img','aria-label':'Últimos preços diários. Valores disponíveis na tabela abaixo.'});
  for(const y of [12,65,118])chart.append(svg('path',{d:'M12 '+y+'H588',stroke:'currentColor',opacity:0.15}));
  ph('rows').replaceChildren();
  let prev;
  for(const row of values){
    const x=12+576*(row.day-series.first)/(series.days-1);
    const y=high===low?65:118-106*(row.amount-low)/(high-low);
    if(prev && prev.day-row.day===1)chart.append(svg('path',{d:'M'+prev.x+' '+prev.y+'L'+x+' '+y,stroke:'var(--accent)','stroke-width':2}));
    const dot=svg('circle',{cx:x,cy:y,r:row===last?5:3,fill:'var(--accent)'});
    const title=svg('title',{});
    title.textContent=localTime.format(row.checked_at)+' · '+reais(row.amount);
    dot.append(title);
    chart.append(dot);
    prev={x,y,day:row.day};
    const tr=ph('rows').insertRow();
    for(const text of [localTime.format(row.checked_at),reais(row.amount),reais(row.low),reais(row.high)])tr.insertCell().textContent=text;
  }
  for(const [day,x,anchor] of [[series.first,12,'start'],[series.first+series.days-1,588,'end']]){
    const label=svg('text',{x,y:142,'text-anchor':anchor,fill:'currentColor','font-size':15});
    label.textContent=new Date(day*86400000).toLocaleDateString('pt-BR',{timeZone:'UTC'});
    chart.append(label);
  }
  ph('chart').replaceChildren(chart);
}
ph('product').onchange=ph('days').onchange=fetchSeries;
ph('source').onchange=drawHistory;
ph('update').onclick=()=>ph('product').value?fetchSeries():load();
document.addEventListener('admin-workspace-change',e=>{
  if(e.detail==='historico-precos')fetchSeries();
});
load();



