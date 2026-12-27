import { isPilotKit } from './maya-pilot-kit.js';
import { pilotPlayer } from './maya-pilot-player.js';
import { evidencePanel, reviewEvidence, routinePreview } from './routine-evidence.js';
import { editorialKinds,publicationHref,reviewHref } from './editorial-paths.js';
import { creativeReview } from './social-creative.js';
import { agentNames, impactNames, decisionNames, matchesDecision, catalogChangeKinds, decisionAreas, decisionArea } from './decision-model.js';

const $ = id => document.getElementById(id);
const requested = new URLSearchParams(location.search).get('id');
const clock = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const filters = ['review-agent', 'review-impact', 'review-state'];
let focusPending = Boolean(requested);
let selectedId = requested;
let loading = false;
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
let queue = [];
let reviewing = false;
const viewSwitch=$('review-view-switch');
const modern=Boolean(viewSwitch);
const cleanReview=modern&&routinePreview();
const viewButtons=modern?[...viewSwitch.querySelectorAll('[data-review-view]')]:[];
const query=new URLSearchParams(location.search);
const areaFilters=$('review-area-filters');
const areas=areaFilters?[...areaFilters.querySelectorAll('[data-area]')]:[];
let selectedArea=!requested&&modern&&Object.hasOwn(decisionAreas,query.get('area'))?query.get('area'):'';
let view=modern&&['pending','history','changes','precheck'].includes(query.get('view'))?query.get('view'):'pending';
let subject=modern&&view==='history'&&/^[a-f0-9]{64}$/.test(query.get('assunto')||'')?query.get('assunto'):'';

const expandedSubjects=new Set();
const historyStatuses=new Set(['reviewed','sent','applied','unchanged','rejected','vetoed','archived']);
function updateViewButtons(){
 for(const button of viewButtons) button.setAttribute('aria-pressed',String(button.dataset.reviewView===view));
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(label, href) {
  const node = element('a', label, 'btn btn-outline-secondary');
  node.href = href;
  return node;
}

function previewImage(src, alt) {
  const frame = element('div', undefined, 'review-photo');
  const image = element('img');
  const missing = element('p', 'Imagem indisponível', 'review-photo-empty');
  missing.hidden = true;
  image.alt = alt;
  image.loading = 'lazy';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('error', () => {
    image.hidden = true;
    missing.hidden = false;
  }, { once: true });
  image.src = src;
  frame.append(image, missing);
  return frame;
}

function productPreview(product) {
  const card = element('section', undefined, 'review-product');
  const figure = element('figure');
  figure.append(product.image ? previewImage(product.image, product.title || 'Produto em revisão') :
    element('div', 'Sem foto de produto', 'review-photo review-photo-empty'),
    element('figcaption', product.imageNote));
  const info = element('div', undefined, 'review-product-info');
  info.append(element('h4', product.title || 'Produto sem título'), element('p', product.description || 'Descrição ainda não informada.', 'feed-detail'));

  const facts = element('dl', undefined, 'review-product-facts');
  const price = product.price;
  for (const [label, value] of [
    ['Categoria', product.category || 'Não informada'],
    ['Vitrine', product.visibility],
    ['Preço', price?.label || 'Sem preço confirmado'],
  ]) {
    const field = element('div');
    field.append(element('dt', label), element('dd', value));
    facts.append(field);
  }
  info.append(facts);
  if (price) info.append(element('p', `Conferido em ${clock.format(price.checkedAt)} · ${price.source === 'live' ? 'Fonte oficial do anúncio' : price.source === 'official' ? 'Monitor de ofertas' : 'Conferência registrada'}`, 'hint'));
  if (product.listing) {
    const external = link('Abrir anúncio de origem', product.listing);
    external.target = '_blank';
    external.rel = 'noopener noreferrer';
    info.append(external);
  }
  if (product.source && (product.source.title || product.source.description)) {
    const source = element('details', undefined, 'decision-votes review-source');
    source.append(element('summary', 'Dados lidos no anúncio'));
    if (product.source.title) source.append(element('p', product.source.title));
    if (product.source.description) source.append(element('p', product.source.description, 'feed-detail'));
    info.append(source);
  }
  card.append(figure, info);
  return card;
}

function comparison(change, appliesToSite) {
  const row = element('section', undefined, 'review-change');
  row.append(element('h4', change.label));
  const pair = element('div', undefined, 'review-pair');
  for (const [key, label] of [['before',appliesToSite ? 'Atual no site' : 'Atual'], ['after','Proposta']]) {
    const side = element('div', undefined, 'review-value review-' + key);
    side.append(element('strong', label));
    const value = change[key];
    if (change.type === 'images' && value.length) {
      const gallery = element('div', undefined, 'review-gallery');
      for (const [index, src] of value.entries()) {
        gallery.append(previewImage(src, change.label + ' · ' + label + ' ' + (index + 1)));
      }
      side.append(gallery);
    } else {
      side.append(element('p', change.type === 'images' ? 'Sem imagem disponível' : value ?? 'Sem valor disponível'));
    }
    pair.append(side);
  }
  row.append(pair);
  return row;
}

function votesBlock(item) {
  const votes = Object.entries(item.votes || {});
  if (!votes.length) return null;
  const approvals = votes.filter(([, vote]) => vote.approve).length;
  const section = element('details', undefined, 'decision-votes');
  section.append(element('summary', `Conselho · ${approvals} a favor · ${votes.length - approvals} contra`));
  const list = element('ul');
  for (const [id,vote] of votes)
    list.append(element('li', `${agentNames[id] || id} · ${vote.approve ? 'A favor' : 'Contra'} · ${vote.reason || 'Sem justificativa registrada'}`));
  section.append(list);
  return section;
}

async function removeProposal(item, button) {
 if(reviewing||loading||!['awaiting_review','approved'].includes(item.status)||!window.confirm('Retirar esta proposta da fila? O registro e os votos permanecem no histórico. Nada será publicado.'))return;
 reviewing=true;button.disabled=true;button.textContent='Retirando…';$('review-refresh').disabled=true;
 window.adminFeedback.set('review-status','Retirando proposta.','loading');
 try{
  const response=await fetch('/admin/review-data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'withdraw',id:item.id,expectedStatus:item.status,expectedTitle:item.title,createdAt:Number(item.created_at),reviewFingerprint:item.reviewFingerprint})});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||'Falha ao retirar.');
  selectedId=null;await load('Proposta retirada. Histórico e votos preservados.','success');
 }catch(error){window.adminFeedback.set('review-status',error.message,'error');button.disabled=false;button.textContent='Tirar da fila';}
 finally{reviewing=false;$('review-refresh').disabled=false;}
}
function withdrawalButton(item){const b=element('button','Tirar da fila','btn btn-outline-danger');b.type='button';b.dataset.intent='withdraw';b.onclick=()=>removeProposal(item,b);return b;}
const kitReview=item=>item.kind==='organic_editorial'&&isPilotKit(item.payload?.productId,item.payload?.maya?.kit);
const autoVitrineKind=item=>!kitReview(item)&&['campaign_draft','organic_editorial'].includes(item.kind);

async function submit(item, approve, actions, autoVitrine=false) {
  if (reviewing || loading) return;
  reviewing = true;
  $('review-refresh').disabled = true;
  const buttons = actions.querySelectorAll('button');
  buttons.forEach(button => { button.disabled = true; });
  window.adminFeedback.set('review-status', 'Registrando decisão…', 'loading');
  try {
    const response = await fetch('/admin/review-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, approve, revision: item.preview.revision ?? undefined, reviewFingerprint:item.reviewFingerprint ?? undefined, liveEvidenceHandle:item.liveEvidence?.handle||undefined, ...(approve && autoVitrine?{autoVitrine:true}:{}), mayaFeedback:actions.closest('article,section')?.querySelector('[data-maya-feedback]')?.value||undefined }),
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 409) await load();
      throw Error(result.error || 'Falha na revisão.');
    }
    const label = result.detail || (approve ? 'Aprovação registrada.' : 'Proposta rejeitada.');
    if(modern&&approve&&editorialKinds.includes(item.kind)&&['applied','reviewed'].includes(result.status)){
      const next=$('review-next-action');
      if(next){
       next.hidden=false;
       const action=link('Abrir este material na Sala de Publicação',publicationHref(item.id));action.className='btn btn-primary';
       next.replaceChildren(element('p','Decisão registrada: '+item.title),action);
      }
    }
    await load(label, approve && result.status === 'rejected' ? 'error' : 'success');
  } catch (error) {
    window.adminFeedback.set('review-status', error.message, 'error');
  } finally {
    reviewing = false;
    $('review-refresh').disabled = false;
    buttons.forEach(button => { button.disabled = false; });
  }
}

function versionDiff(differences){
 const result=element('dl',undefined,'review-version-diff');
 for(const d of differences||[]){
  const row=element('div');
  row.append(element('dt',d.label),element('dd','Antes: '+d.before,'review-version-before'),element('dd','Agora: '+d.after,'review-version-after'));
  result.append(row);
 }
 return result;
}

function archiveForm(item){
 const next=item.replacement;
 if(!modern||!item.reviewFingerprint||!next?.fingerprint||!['awaiting_review','approved'].includes(item.status))return null;
 const box=element('details',undefined,'review-archive');
 box.append(element('summary','Arquivar esta versão anterior'));
 const form=element('form',undefined,'review-archive-form');
 form.append(element('p','Substituta: '+next.title+' · '+clock.format(next.createdAt)+'. Os votos ficam no histórico; a substituta não será aprovada.','hint'));
 if(next.differences?.length)form.append(versionDiff(next.differences));
 const label=element('label','Motivo do arquivamento','form-label');
 const input=element('textarea',undefined,'form-control');
 input.rows=2;input.minLength=5;input.maxLength=240;input.required=true;
 label.append(input);form.append(label);
 const btn=element('button','Arquivar e manter no histórico','btn btn-outline-secondary');btn.type='submit';
 const status=element('p',undefined,'hint');status.setAttribute('role','status');form.append(btn,status);box.append(form);
 form.addEventListener('submit',async e=>{
  e.preventDefault();const reason=input.value.trim();
  if(reason.length<5){status.textContent='Informe um motivo com pelo menos 5 caracteres.';return;}
  if(reviewing||loading)return;
  btn.disabled=true;reviewing=true;$('review-refresh').disabled=true;status.textContent='Arquivando…';
  try{
   const res=await fetch('/admin/review-data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    action:'archive_version',id:item.id,replacementId:next.id,reason,reviewFingerprint:item.reviewFingerprint,replacementFingerprint:next.fingerprint,
   })});
   const result=await res.json();
   if(!res.ok)throw Error(result.error||'Não foi possível arquivar.');
   selectedId=next.id;
   await load('Versão arquivada. O histórico e os votos foram preservados.','success');
  }catch(err){status.textContent=err.message;}
  finally{reviewing=false;btn.disabled=false;$('review-refresh').disabled=false;}
 });
 return box;
}

function reviewedPrice(item) {
  const proof=item.liveEvidence;
  if(proof?.ready===false)return null;
  if(proof){
    const checks=Array.isArray(proof.checks)?proof.checks:[];
    // Do not combine prices from different listings into a single headline value.
    return checks.length===1&&Number.isSafeInteger(checks[0]?.amount)&&checks[0].amount>0?checks[0].price:null;
  }
  return item.preview.product?.price?.label||null;
}
function priceComparison(item, price) {
  if(!price)return null;
  const normalizePrice=value=>String(value||'').replace(/\s/g,'');
  const brl=/^R\$\s*\d{1,3}(?:\.\d{3})*,\d{2}$/;
  const candidates=(item.previousVersion?.differences||[]).filter(({label,before,after})=>
    ['Preço','Preço exibido'].includes(label)&&brl.test(before)&&normalizePrice(after)===normalizePrice(price)&&
    normalizePrice(before)!==normalizePrice(price));
  if(candidates.length!==1)return null;
  if(item.previousVersion.differences.some(({label})=>/link|variante|produto|vendedor/i.test(label)))return null;
  const cents=value=>Number(normalizePrice(value).replace(/[^0-9]/g,''));
  const old=cents(candidates[0].before),current=cents(price);
  if(!old||!current||!Number.isSafeInteger(old)||!Number.isSafeInteger(current))return null;
  const rate=(current-old)/old;
  const delta=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'}).format(rate);
  const change=element('p',delta+' vs versão anterior','clean-price-change');
  change.dataset.cleanTone=rate<0?'ready':'blocked';
  return change;
}
function cleanStatus(item) {
  if(item.liveEvidence?.ready===false){
    const cause=item.liveEvidence.state;
    if(['unavailable','error','changed','claim','mismatch'].includes(cause))return ['Bloqueado','blocked'];
    if(cause==='unmapped')return ['Falta vincular','pending'];
    return ['Aguarda conferência','waiting'];
  }
  if(historyStatuses.has(item.status))return [item.preview.result.label,['rejected','vetoed'].includes(item.status)?'blocked':'ready'];
  return [item.preview.result.label,item.actionable?'pending':'waiting'];
}

function render(item) {
  const preview = item.preview;
  const section = element('article', undefined, 'review-entry decision-card'+(cleanReview?' clean-card':''));
  section.tabIndex = -1;
  section.dataset.focused = String(item.id === requested || Boolean(requested && item.selected_match));
  const meta = element('div', undefined, 'decision-meta');
  if(modern){
   const area=decisionArea(item),badge=element('span',decisionAreas[area],'decision-pill ops-state');
   badge.dataset.intent=area==='marketing'?'decision':area==='product'?'ready':'audit';
   meta.append(badge);
  }
  meta.append(element('span', agentNames[item.author_id] || item.author_id, 'decision-pill'),
    element('span', impactNames[preview.impact], 'decision-pill'),
    element('span', item.liveEvidence?.ready===false?'Aguarda conferência':preview.result.label, 'decision-pill decision-status'));
  if (item.created_at > 0) meta.append(element('time', clock.format(item.created_at)));
  const compact=modern&&view==='pending'&&!historyStatuses.has(item.status);
  if(cleanReview){
    const [status,tone]=cleanStatus(item);
    const header=element('div',undefined,'clean-card-top'),badge=element('span',status,'clean-badge');
    badge.dataset.cleanTone=tone;header.append(element('h3',preview.product?.title||item.title),badge);section.append(header);
    if(preview.product||item.liveEvidence){
      const price=reviewedPrice(item);
      const priceRow=element('div',undefined,'clean-value-row');
      priceRow.append(element('strong',price||(item.liveEvidence?.ready?'Ver preços conferidos':'Preço não confirmado'),'clean-card-value'));
      const previous=priceComparison(item,price);
      if(previous)priceRow.append(previous);
      section.append(priceRow);
      section.append(evidencePanel(reviewEvidence(item)));
    }
  }else {
    section.append(meta, element('h3', item.title));
    if(modern&&(preview.product||item.liveEvidence))section.append(evidencePanel(reviewEvidence(item),{mobileOnly:true}));
  }
  const disclosure=cleanReview||compact;
  const extra=disclosure?element('details',undefined,'review-comparison review-extra'+(cleanReview?' clean-card-details':'')):section;
  if(disclosure)extra.append(element('summary',cleanReview?'Como funciona e mais detalhes':'Ver detalhes, histórico e votos'));
  if(cleanReview){
    meta.querySelector('.decision-status')?.remove();
    extra.append(meta);
    if(preview.product?.title&&preview.product.title!==item.title)extra.append(element('p',item.title,'feed-detail'));
  }
  if(compact){
    const effect=kitReview(item)?'Aprova o pacote editorial e prepara o rascunho. Nada sai automaticamente.':catalogChangeKinds.includes(item.kind)?'Aplica a alteração na vitrine após a conferência da versão.':
      autoVitrineKind(item)?(modern?'Publica na vitrine Preview quando o link, a revisão e o ritmo estiverem em dia. Não envia ao Instagram.':'Cria apenas um rascunho.'):
      item.kind==='seo_guide'?'Publica o guia na vitrine, não nas redes sociais.':'Libera o material para uso manual. Nada é enviado automaticamente.';
    (cleanReview?extra:section).append(element('p',item.actionable?'Se aprovar: '+effect:'Aprovação indisponível nesta etapa.','review-decision-summary'));
  }
  if (item.versionChanges?.length)
    (cleanReview&&view!=='changes'?extra:section).append(element('p','Nova versão · Alterado: '+item.versionChanges.join(', ')+'. A revisão anterior não é transferida.','review-alert'));
  if(item.previousVersion?.differences.length) {
    const target=cleanReview&&view!=='changes'?extra:section;
    target.append(element('h4',modern&&view==='changes'?'Diferenças desde a última revisão':'Diferenças em relação à versão anterior'),versionDiff(item.previousVersion.differences));
  }
  if(item.archive_reason){
    const recorded=element('div',undefined,'review-alert');
    recorded.append(element('strong','Versão arquivada'),element('p','Motivo: '+item.archive_reason));
    if(item.archived_at)recorded.append(element('p','Registrado em '+clock.format(item.archived_at)+'. Os votos permanecem nesta versão.'));
    if(item.replacement_id)recorded.append(link('Abrir versão substituta',reviewHref(item.replacement_id)));
    section.append(recorded);
  }
  if(item.duplicateCount){
    const history=element('details',undefined,'decision-votes');
    history.append(element('summary',item.duplicateCount+' ocorrência(s) idêntica(s) agrupada(s)'));
    const list=element('ul');
    for(const entry of item.occurrences||[]){
      const actors=Object.entries(entry.votes||{}).map(([id,vote])=>(agentNames[id]||id)+': '+(vote.approve?'a favor':'contra')+(vote.reason?' · '+vote.reason:''));
      const status={voting:'Em votação',approved:'Aprovada pelo conselho',awaiting_review:'Aguardando revisão',reviewed:'Revisada',rejected:'Recusada',applied:'Aplicada',sent:'Envio registrado',unchanged:'Sem mudança'};
      const title=[agentNames[entry.author_id]||entry.author_id, clock.format(entry.created_at),status[entry.status]||entry.status].join(' · ');
      const row=element('li',title);
      if(actors.length){
        const votes=element('ul');
        for(const actor of actors) votes.append(element('li',actor));
        row.append(votes);
      }
      list.append(row);
    }
    history.append(list);
    if(item.duplicateCount>12)history.append(element('p','Mostrando as 12 ocorrências mais recentes. O total mantém todo o histórico.','hint'));
    extra.append(history);
  }

  if(item.liveEvidence){
    const proof=item.liveEvidence;
    const block=element('section',undefined,proof.ready?'review-source':'review-alert');
    block.append(element('h4',proof.ready?'Conferido na fonte oficial':'Fora da fila de aprovação'));
    if(proof.reason)block.append(element('p',proof.reason));
    const checksTarget=cleanReview&&!proof.ready?extra:block;
    for(const check of proof.checks){
      const url=URL.parse(check.listing||'');
      checksTarget.append(element('p',check.price+' · '+check.title+' · '+clock.format(check.checkedAt)));
      if(url?.origin==='https://produto.mercadolivre.com.br'){
        const a=link('Ver anúncio conferido',url.href);a.target='_blank';a.rel='noopener noreferrer';checksTarget.append(a);
      }
    }
    if(!proof.ready){
      const verify=element('button','Conferir agora','btn btn-outline-secondary');
      verify.type='button';
      verify.onclick=async()=>{
        if(loading||reviewing)return;
        reviewing=true;verify.disabled=true;
        window.adminFeedback.set('review-status','Consultando a fonte…','loading');
        try{
          const res=await fetch('/admin/review-data',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({action:'verify_live',id:item.id,reviewFingerprint:item.reviewFingerprint})});
          const reply=await res.json();
          if(!res.ok)throw Error(reply.error);
          if(reply.evidence?.ready)view='pending';
          await load(reply.evidence?.ready?'Conferência concluída. Proposta movida para Pendentes.':reply.evidence?.reason,
            reply.evidence?.ready?'success':'error');
        }catch(error){window.adminFeedback.set('review-status',error.message,'error');}
        finally{reviewing=false;verify.disabled=false;$('review-refresh').disabled=false;}
      };
      const refuse=element('button','Recusar rascunho','btn btn-outline-secondary');
      refuse.type='button';
      refuse.onclick=()=>submit(item,false,block);
      if(cleanReview)verify.className='btn btn-primary';
      const actions=element('div',undefined,'actions routine-precheck-actions'+(cleanReview?' clean-card-actions':''));
      actions.append(verify,refuse,withdrawalButton(item));block.append(actions);
      if(modern&&proof.state==='unmapped'&&item.payload?.productId==='redmi-buds-6-play')
        block.append(link('Abrir piloto manual na Shopee','/admin/publicacao?piloto=redmi#decisoes-publicacao'));
      section.append(block);
      if(cleanReview)section.append(extra);
      return section;
    }
    (cleanReview?extra:section).append(block);
  }
  if (preview.product) (cleanReview?extra:section).append(productPreview(preview.product));
  extra.append(element('p', [decisionNames[item.kind], item.detail].filter(Boolean).join(' · '), 'feed-detail'));

  const path = element('ol', undefined, 'review-path');
  path.setAttribute('aria-label', 'Caminho da alteração');
  for (const part of preview.path) path.append(element('li', part));
  extra.append(path);

  const links = element('div', undefined, 'actions');
  if (preview.siteUrl) links.append(link('Ver na vitrine', preview.siteUrl));
  links.append(link('Abrir área afetada', preview.editorUrl));
  if (item.kind === 'social_reply') {
    const url = URL.parse(item.payload.url || '');
    if (url && ['https://www.instagram.com','https://instagram.com'].includes(url.origin)) {
      const external = link('Abrir publicação no Instagram', url.origin + url.pathname);
      external.target = '_blank';
      external.rel = 'noopener noreferrer';
      links.append(external);
    }
  }
  if(modern&&editorialKinds.includes(item.kind)){
   const fromSala=query.get('origem')==='publicacao'&&(requested===item.id||item.selected_match);
   if(fromSala||['applied','reviewed'].includes(item.status))
    (cleanReview&&!fromSala?extra:section).append(link(fromSala?'Voltar a este material na Sala':'Abrir este material na Sala',publicationHref(item.id)));
  }
  if(modern&&view!=='history'&&item.versionGroup)
    links.append(link('Histórico deste assunto','/admin/revisoes?view=history&assunto='+encodeURIComponent(item.versionGroup)+'#propostas'));
  extra.append(links);
  for (const alert of preview.alerts) section.append(element('p', alert, 'review-alert'));
  if (item.kind === 'social_reply' && item.payload.comment) section.append(element('p', 'Comentário original: ' + item.payload.comment));
  if (preview.changes.length && (item.kind !== 'create_product' || !preview.product)) {
    const compare = element('details', undefined, 'review-comparison');
    compare.open = catalogChangeKinds.includes(item.kind);
    compare.append(element('summary', 'Antes e depois'));
    for (const change of preview.changes) compare.append(comparison(change, catalogChangeKinds.includes(item.kind)));
    (cleanReview?extra:section).append(compare);
  }
  if(item.kind==='organic_editorial'){
    const material=element('div',undefined,'review-comparison');
    material.append(element('h3','Legenda para revisão'));
    const caption=element('textarea',undefined,'form-control');
    caption.value=item.payload.caption||'';caption.rows=compact?5:8;caption.readOnly=true;
    caption.setAttribute('aria-label','Legenda editorial');
    if(kitReview(item)){
      material.prepend(element('h3','Reel e capa · versão para revisão'));
      material.append(pilotPlayer());
    }
    material.append(caption,element('p','Evidência conferida em '+(item.payload.verifiedOn||'data não registrada')+'.','hint'));
    if(modern&&item.payload.maya){
      const art=item.payload.maya.art;
      material.append(element('p','Ângulo: '+(item.payload.maya.angle==='escolha'?'O que conferir antes de escolher':'Uso no dia a dia')+'.','hint'));
      if(art?.kind==='photo'&&/^\/media\/[a-f0-9]{64}\.webp$/.test(art.image||'')&&item.actionable){
       const img=previewImage(art.image,'Foto da variante para revisão');material.append(img);
      }
      material.append(link('Ver a ficha criativa da Maya','/admin/criativos?produto='+encodeURIComponent(item.payload.productId)+'#ficha-criativa'));
      if(item.actionable){
       const field=element('label','O que a Maya pode aprender desta decisão? (opcional)');
       const input=element('select',undefined,'form-select');input.dataset.mayaFeedback='';
       for(const [key,word] of [['','Sem observação'],['abertura','Manter a abertura'],['direto','Deixar a legenda mais direta'],['contexto','Explicar melhor para quem serve'],['fonte','Reforçar a fonte ou o fato'],['foto','Trocar imagem ou conferir autorização']]){
        const option=element('option',word);option.value=key;input.append(option);
       }
       field.append(input);material.append(field);
      }
    }

    const sources=element('ul');
    for(const source of item.payload.sources||[]){
      const url=URL.parse(source.url||'');
      if(!url||url.protocol!=='https:'||url.username||url.password)continue;
      const reference=link(source.title,url.href);reference.target='_blank';reference.rel='noopener noreferrer';
      const li=element('li');li.append(reference);sources.append(li);
    }
    if(compact)extra.append(sources);else material.append(sources);
    if(item.status==='applied'){
      const copy=element('button','Copiar legenda aprovada','btn btn-outline-secondary');copy.type='button';
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(caption.value);copy.textContent='Legenda copiada';}catch{caption.select();}};
      if(location.hostname!=='feature-control-theme.meccartplace.pages.dev')material.append(copy);
      if(item.detail?.startsWith('Legenda aprovada. Aguardando vaga')){
       material.append(element('p',item.detail,'hint'),link('Ver limite e fila de campanhas','/admin/marketing#fluxo'));
      }else material.append(link('Abrir campanha planejada','/admin/marketing?campanha='+encodeURIComponent('c-'+item.id.slice(3,27))+'#campanhas'));
    }
    section.append(material);
  }
  if (item.kind === 'social_creative' && Array.isArray(item.payload.scenes)){
    if(compact){
      section.append(element('h4','Legenda proposta'),element('p',item.payload.caption,'creative-caption'));
      const piece=element('details',undefined,'review-comparison');
      piece.append(element('summary','Ver peça e roteiro'),creativeReview(item));section.append(piece);
    }else section.append(creativeReview(item));
  }
  const votes = votesBlock(item);
  if (votes) extra.append(votes);
  if (item.executive_rationale) extra.append(element('p', 'Parecer do CEO: ' + item.executive_rationale, 'decision-rationale'));
  if (item.kind === 'social_reply' && item.status === 'reviewed') {
    const actions = element('div', undefined, 'actions');
    const text = element('textarea', undefined, 'form-control');
    text.value = item.payload.reply || '';
    text.readOnly = true;
    text.setAttribute('aria-label','Resposta aprovada');
    const copy = element('button','Copiar resposta aprovada','btn btn-primary');
    copy.type = 'button';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(text.value); copy.textContent = 'Resposta copiada'; }
      catch { text.select(); }
    };
    const record = element('button','Registrar envio manual','btn btn-outline-secondary');
    record.type = 'button';
    const message = element('p','','hint');
    message.setAttribute('role','status');
    record.onclick = async () => {
      if (!window.confirm('Você já enviou esta resposta no Instagram?')) return;
      record.disabled = true;
      try {
        const response = await fetch('/admin/review-data',{
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({action:'record_reply_sent',id:item.id}),
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        message.textContent = 'Envio registrado no painel.';
        record.hidden = true;
      } catch (error) { message.textContent = error.message; record.disabled = false; }
    };
    actions.append(copy,record);
    section.append(text,actions,message);
  }
  if (historyStatuses.has(item.status)) {
    if(cleanReview)section.append(extra);
    return section;
  }
  if (!item.actionable) section.append(element('p', item.ceoSupported
    ? 'Confira a sugestão e faça o ajuste pelo editor ou pelo monitor de ofertas.'
    : 'A alteração ainda precisa de decisão favorável do CEO.', 'hint'));
  const actions = element('div', undefined, 'actions review-actions'+(cleanReview?' clean-card-actions':''));
  const appliesToSite = catalogChangeKinds.includes(item.kind);
  const approveLabel = kitReview(item)?'Aprovar pacote e criar rascunho':appliesToSite ? 'Aprovar e aplicar no site' :
    autoVitrineKind(item) ? (modern?'Aprovar para vitrine Preview':'Aprovar e criar rascunho') : item.kind === 'seo_guide' ? 'Aprovar e publicar guia' : 'Liberar para uso manual';
  const combine=cleanReview&&item.actionable&&autoVitrineKind(item);
  const alternatives=combine?element('details',undefined,'clean-card-details'):null;
  if(alternatives)alternatives.append(element('summary','Mais opções'));
  for (const approve of item.actionable ? [true,false] : [false]) {
    const button = element('button', approve ? approveLabel : 'Rejeitar', approve ? 'btn btn-primary' : 'btn btn-outline-secondary');
    button.type = 'button';
    if(modern)button.dataset.intent='decision';
    button.disabled = approve && appliesToSite && preview.revision === null;
    button.onclick = () => submit(item, approve, actions, Boolean(approve&&modern&&autoVitrineKind(item)));
    (!approve&&alternatives?alternatives:actions).append(button);
  }
  if(modern&&item.actionable&&autoVitrineKind(item)){
    const draft=element('button','Aprovar só o rascunho','btn btn-outline-secondary');
    draft.type='button';draft.dataset.intent='decision';
    draft.onclick=()=>submit(item,true,actions);
    if(alternatives){alternatives.append(draft);actions.append(alternatives);}
    else actions.append(draft);
  }
  if(['awaiting_review','approved'].includes(item.status))(alternatives||actions).append(withdrawalButton(item));
  section.append(actions);
  const archive=archiveForm(item);
  if(archive)(cleanReview?extra:section).append(archive);
  if(disclosure)section.append(extra);
  return section;
}

function renderFiltered() {
  const [agent, impact, status] = filters.map(id => $(id).value);
  const term = normalize($('review-search').value.trim());
  const matches = queue.filter(item => (!subject || item.versionGroup===subject) && (matchesDecision(item, { agent, impact, status }) || (agent && item.occurrences?.some(x=>x.author_id===agent) && matchesDecision(item, { agent:'', impact, status }))) &&
    normalize([item.title, item.preview.product?.title, item.preview.product?.category].join(' ')).includes(term));
  const visible=selectedArea?matches.filter(item=>decisionArea(item)===selectedArea):matches;
  const topics=new Map();
  for(const item of matches){
   const area=decisionArea(item);
   if(!topics.has(area))topics.set(area,new Set());
   topics.get(area).add(item.versionGroup||item.id);
  }
  for(const b of areas){
   const key=b.dataset.area,count=key?(topics.get(key)?.size||0):new Set(matches.map(i=>i.versionGroup||i.id)).size;
   b.textContent=(decisionAreas[key]||'Todas as áreas')+' · '+count;
   b.setAttribute('aria-pressed',String(key===selectedArea));
  }
  const groups=new Map();
  for(const item of visible){
    const key=modern&&item.versionGroup?item.versionGroup:item.id;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  $('review-count').textContent = modern?`${groups.size} assunto(s) · ${visible.length} versão(ões)`:`${visible.length} de ${queue.length} propostas`;

  const list = $('review-list');
  const detail = $('review-detail');
  list.replaceChildren();
  detail.hidden = !visible.length;
  if (!visible.length) {
    list.append(element('p', queue.length ? 'Nenhuma proposta corresponde aos filtros.' : (modern&&view==='history'?'Nenhuma decisão no histórico.':modern&&view==='changes'?'Nenhuma versão pendente difere da última revisão registrada.':view==='precheck'?'Nenhum rascunho aguardando conferência.':'Nenhuma proposta pendente.'), cleanReview&&!queue.length?'clean-status-line':'admin-empty'));
    if(cleanReview&&!queue.length)list.firstElementChild.dataset.cleanTone='ready';
    detail.replaceChildren();
    return;
  }
  const buttons = new Map();
  function select(item, reveal = false) {
    selectedId = item.id;detail.hidden=false;
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === selectedId));
    const card = render(item);
    detail.replaceChildren(card);
    if (reveal && detail.getBoundingClientRect().top > innerHeight - 100) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'start' });
    }
  }
  function entry(item,label){
    const button=element('button',undefined,'team-entry');
    button.type='button';button.setAttribute('aria-controls','review-detail');
    button.append(element('strong',label || item.preview.product?.title || item.title),
      element('span',(cleanReview?[decisionAreas[decisionArea(item)],cleanStatus(item)[0]]:[modern?decisionAreas[decisionArea(item)]:'',decisionNames[item.kind],item.preview.result.label,item.duplicateCount?'+'+item.duplicateCount+' idêntica(s)':'',
        item.versionChanges?.length?'Nova versão':'',modern?clock.format(item.created_at):'']).filter(Boolean).join(' · ')));
    button.onclick=()=>select(item,true);buttons.set(item.id,button);
    return button;
  }
  for(const [key,items] of groups){
    if(!modern||items.length===1){list.append(entry(items[0]));continue;}
    items.sort((a,b)=>b.created_at-a.created_at||b.id.localeCompare(a.id));
    const latest=items[0],topic=element('section',undefined,'review-topic');
    topic.setAttribute('aria-label',latest.preview.product?.title||latest.title);
    topic.append(entry(latest));
    const other=items.slice(1);
    const pending=other.filter(x=>!historyStatuses.has(x.status)).length;
    const versions=element('details',undefined,'review-version-list');
    versions.open=expandedSubjects.has(key)||other.some(x=>x.id===selectedId);
    versions.addEventListener('toggle',()=>versions.open?expandedSubjects.add(key):expandedSubjects.delete(key));
    const suffix=pending?` · ${pending} pendente(s)`:'';
    versions.append(element('summary',`Ver ${other.length} versão(ões) anterior(es)${suffix}`));
    for(const old of other)versions.append(entry(old,old.title));
    topic.append(versions);list.append(topic);
  }
  const exact=visible.find(item=>item.id===selectedId)||visible.find(item=>focusPending&&item.selected_match);
  if(modern&&focusPending&&requested&&!exact){
   list.prepend(element('p','A versão pedida não está nesta fila. Nenhuma outra proposta foi aberta.', 'review-alert'));
   detail.replaceChildren();detail.hidden=true;
   for(const button of buttons.values())button.setAttribute('aria-pressed','false');
  }else select(exact||[...groups.values()][0][0]);
}

// Share the same pending-query result with the read-only overview; no change to the decision workflow.
function publishApprovalSnapshot(data){
 const root=$('approval-overview');if(!root)return;
 root.approvalReviewSnapshot=data;root.dispatchEvent(new Event('approval-review-snapshot'));
}
async function load(message, tone) {
  if (loading) return;
  loading = true;
  $('review-refresh').disabled = true;
  window.adminFeedback.set('review-status', 'Buscando propostas…', 'loading');
  try {
    async function fetchView(selectedView){
      const params=new URLSearchParams({scope:'reviews'});
      if(selectedId)params.set('id',selectedId);
      if(modern)params.set('view',selectedView==='precheck'?'pending':selectedView);
      const response=await fetch('/admin/team-data?'+params,{cache:'no-store'});
      if(!response.ok)throw Error('Fila de revisão indisponível.');
      const data=await response.json();
      if(['pending','precheck'].includes(selectedView))publishApprovalSnapshot(data);
      return data;
    }
    let data=await fetchView(view);
    if(modern&&view==='pending'&&selectedId&&data.held?.some(x=>x.id===selectedId||focusPending&&x.selected_match))
      view='precheck';
    else if(modern&&focusPending&&requested&&view==='pending'&&!data.items.some(x=>x.id===requested||x.selected_match)){
      const history=await fetchView('history');
      if(history.items.some(x=>x.id===requested||x.selected_match)){view='history';data=history;}
    }
    updateViewButtons();
    queue = view==='precheck'?data.held||[]:data.items;
    const badge=viewButtons.find(b=>b.dataset.reviewView==='precheck');
    if(badge&&view!=='history'&&view!=='changes')badge.textContent='Pré-conferência · '+(data.held?.length||0);
    if(selectedId && !queue.some(item=>item.id===selectedId)) selectedId=queue.find(item=>item.selected_match)?.id || selectedId;
    $('review-alerts').replaceChildren(...(data.alerts.length ? data.alerts.map(agent =>
      element('li', agent.name + ' · ' + (agent.status === 'blocked' ? 'Execução bloqueada' : 'Falha na execução'))) :
      [element('li', 'Nenhuma falha urgente no momento.')]));
    renderFiltered();
    if (focusPending) {
      focusPending = false;
      const target = $('review-items').querySelector('[data-focused=true]');
      if (target) { target.focus({ preventScroll: true }); target.scrollIntoView({ block: 'start' }); }
      else message ||= 'A proposta solicitada saiu da fila de revisão.';
    }
    window.adminFeedback.set('review-status', message || '', tone);
  } catch (error) {
    if(['pending','precheck'].includes(view))publishApprovalSnapshot(null);
    window.adminFeedback.set('review-status', error.message, 'error');
  } finally {
    loading = false;
    $('review-refresh').disabled = reviewing;
  }
}

for(const b of areas)b.addEventListener('click',()=>{
 if(loading||reviewing)return;
 selectedArea=b.dataset.area;selectedId=null;renderFiltered();
});
for (const id of filters) $(id).addEventListener('change', renderFiltered);
$('review-search').addEventListener('input', renderFiltered);
$('review-refresh').onclick = () => load();
updateViewButtons();
for(const button of viewButtons)button.addEventListener('click',()=>{
 if(loading||reviewing||view===button.dataset.reviewView)return;
 view=button.dataset.reviewView;selectedId=null;focusPending=false;
 $('review-state').value='';updateViewButtons();load();
});
load();

