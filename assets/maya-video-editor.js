import { normalizeVideoPlan, videoRecorderType, videoStyles } from './maya-video-model.js';
import { drawMayaFrame, loadMayaImages } from './maya-video-render.js';

const $ = id => document.getElementById(id);
const form = $('maya-video-form');
const canvas = $('maya-video-preview');
const ctx = canvas.getContext('2d');
const status = $('maya-video-status');
const productSelect = $('maya-video-product');
const sceneList = $('maya-video-scenes');
const audioElement = $('maya-video-audio');
const humanPreview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const money = amount => (amount / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const labels = { official:'Monitor oficial', manual:'Conferência manual', magalu:'Magalu', facebook:'Facebook / Meta', mercadolivre:'Mercado Livre' };
let products = [];
let product;
let material;
let images = new Map();
let tts = false;
let audioBlob = null;
let audioUrl = '';
let loading = 0;
let busy = false;
let dirty = false;

function tell(message) { status.textContent = message; }

async function api(params = {}, body) {
  const response = await fetch('/admin/maya-video?' + new URLSearchParams(params), {
    cache: 'no-store',
    ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  if (response.ok && body?.action === 'tts') return response.blob();
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Editor indisponível.');
  return data;
}

function resetAudio() {
  audioElement.pause();
  audioElement.removeAttribute('src');
  audioElement.hidden = true;
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = '';
  audioBlob = null;
}

function rowControls(scene) {
  const row = document.createElement('fieldset');
  row.className = 'maya-video-scene';
  const legend = document.createElement('legend');
  legend.textContent = 'Cena ' + (sceneList.children.length + 1);
  row.append(legend);
  for (const [key, labelName, value, limit] of [
    ['duration', 'Duração em segundos', scene.duration, 20],
    ['screenText', 'Texto na tela', scene.screenText, 88],
    ['voice', 'Narração', scene.voice, 170],
    ['image', 'Foto', scene.image, 0],
  ]) {
    const label = document.createElement('label');
    label.textContent = labelName;
    const control = document.createElement(key === 'image' ? 'select' : 'input');
    control.className = key === 'image' ? 'form-select' : 'form-control';
    control.dataset.field = key;
    if (key === 'image') {
      product.images.forEach((path, index) => control.add(new Option('Foto ' + (index + 1), path)));
      if (value && !product.images.includes(value)) control.add(new Option('Foto removida', value));
    } else if (key === 'duration') {
      control.type = 'number';
      control.min = '1';
      control.max = String(limit);
      control.required = true;
    } else {
      control.maxLength = limit;
      control.required = key === 'screenText';
    }
    control.value = value || '';
    label.append(control);
    row.append(label);
  }
  sceneList.append(row);
}

function defaultPlan(style) {
  const first = { flash: 'Confira esta oferta', benefits: 'O que vale conferir neste produto?', compare: 'Compare antes de escolher' };
  const second = { flash: 'Veja o anúncio', benefits: product.description.slice(0, 88) || product.category, compare: 'Compare preço, frete e prazo no anúncio' };
  const prompts = [
    [3, product.name, product.name],
    [6, second[style], 'Confira os detalhes no anúncio do parceiro.'],
    [6, 'Confira no Link na Bio', 'O link da oferta está na bio.'],
  ];
  return { style, track:'none', narration:false, hook:first[style], scenes:prompts.map(([duration, screenText, voice], index) => ({
    duration, screenText, voice, image:product.images[index % product.images.length],
  })) };
}

function setPlan(plan) {
  form.elements.style.value = plan.style;
  form.elements.track.value = plan.track;
  form.elements.narration.checked = plan.narration;
  form.elements.hook.value = plan.hook;
  sceneList.replaceChildren();
  plan.scenes.forEach(rowControls);
}

function readPlan() {
  return normalizeVideoPlan({
    style:form.elements.style.value, track:form.elements.track.value, narration:form.elements.narration.checked,
    hook:form.elements.hook.value,
    scenes:[...sceneList.children].map(row => Object.fromEntries([...row.querySelectorAll('[data-field]')]
      .map(el => [el.dataset.field, el.type === 'number' ? el.valueAsNumber : el.value]))),
  }, product?.images || []);
}

function updateControls() {
  $('maya-video-fields').disabled = busy || !product?.images.length;
  productSelect.disabled = busy;
  $('maya-video-tts').disabled = busy || dirty || !material?.plan.narration || !tts;
  $('maya-video-export').disabled = busy || dirty || !['approved', 'published'].includes(material?.status)||(humanPreview&&material?.humanReceipt!==true);
  $('maya-video-approve').disabled = busy || dirty || !product?.offer || !(material?.status==='pending_review'||humanPreview&&material?.status==='approved'&&material?.humanReceipt!==true);
  if(humanPreview)$('maya-video-approve').textContent=material?.status==='approved'&&material?.humanReceipt!==true?'Reaprovar versão salva':'Aprovar versão salva';
  $('maya-video-play').disabled = busy || !product?.images.length || !images.size;
  $('maya-video-add').disabled = busy || !product?.images.length || sceneList.children.length >= 5;
  $('maya-video-remove').disabled = busy || !product?.images.length || sceneList.children.length <= 2;
}

function paint(plan, ms = 0, target = ctx, imageSet = images, facts = product) {
  drawMayaFrame(target, plan, { ...facts, priceLabel:facts.offer ? money(facts.offer.amount) : '' }, imageSet, ms, reducedMotion.matches);
}

function redraw() {
  updateControls();
  const plan = readPlan();
  if (plan) paint(plan);
  else ctx.clearRect(0, 0, canvas.width, canvas.height);
  $('maya-video-duration').textContent = plan ? plan.durationSeconds + ' s' : 'Ajuste as cenas para 7–45 s no total.';
}

async function openProduct(id, existing = null) {
  const token = ++loading;
  product = products.find(p => p.id === id);
  material = existing;
  resetAudio();
  dirty = false;
  images = new Map();
  sceneList.replaceChildren();
  if (!product) { updateControls(); return; }
  productSelect.value = id;
  const check = product.offer;
  $('maya-video-facts').textContent = check
    ? `${product.name} · ${money(check.amount)} · ${labels[check.source] || 'Cotação'} · ${new Date(check.checkedAt).toLocaleString('pt-BR', {timeZone:'America/Sao_Paulo'})}`
    : product.name + ' · Sem preço recente conferido';
  $('maya-video-description').textContent = product.description || product.category;
  $('maya-video-link').href = product.bioUrl;
  $('maya-video-link').hidden = false;
  form.elements.format.value = existing?.format || 'both';
  if (product.images.length) setPlan(existing?.plan || defaultPlan('flash'));
  tell(!product.images.length ? 'Cadastre uma foto deste anúncio na Biblioteca para montar o vídeo.'
    : !check ? 'O rascunho pode ser salvo. Registre uma cotação recente para liberar a exportação.'
    : existing&&humanPreview&&existing.status==='approved'&&existing.humanReceipt!==true?'Aprovação antiga sem recibo humano. Reconfirme a versão salva antes de exportar.'
    : existing ? 'Versão carregada. ' + (tts ? '' : 'Narração por API não configurada.') : 'Pronto para editar.');
  redraw();
  if (product.images.length) {
    const loaded = await loadMayaImages(product.images);
    if (token === loading) { images = loaded; redraw(); }
  }
}

function changed() {
  dirty = true;
  resetAudio();
  redraw();
}

form.addEventListener('input', changed);
productSelect.onchange = () => openProduct(productSelect.value).catch(error => tell(error.message));
$('maya-video-template').onclick = () => { setPlan(defaultPlan(form.elements.style.value)); changed(); };
$('maya-video-add').onclick = () => { rowControls({ duration:4, screenText:product.name, voice:'', image:product.images[0] }); changed(); };
$('maya-video-remove').onclick = () => { sceneList.lastElementChild.remove(); changed(); };

async function operation(fn) {
  if (busy) return;
  busy = true;
  updateControls();
  try { await fn(); } catch (error) { tell(error.message || 'Não foi possível concluir a operação.'); }
  finally { busy = false; updateControls(); }
}

form.onsubmit = event => {
  event.preventDefault();
  operation(async () => {
    const plan = readPlan();
    if (!plan) throw Error('Confira imagens e textos e deixe o gancho com até 3 s.');
    const { saved } = await api({}, { action:'save', id:material?.id, version:material?.version, productId:product.id, format:form.elements.format.value, plan });
    resetAudio();
    material = { ...saved, plan };
    dirty = false;
    const url = new URL(location.href);
    url.searchParams.set('video', saved.id);
    url.hash = 'editor-video';
    history.replaceState(null, '', url);
    document.dispatchEvent(new Event('maya-video-saved'));
    tell('Rascunho salvo. Reveja a prévia antes de aprovar.');
  });
};

$('maya-video-approve').onclick = () => operation(async () => {
  const preview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
  if(preview&&!confirm('Aprovar a versão salva deste vídeo? Nenhum envio será feito.'))return;
  const response = await fetch('/admin/team-data?scope=creatives', { method:'POST',
    headers:{ 'Content-Type':'application/json' },
    body:JSON.stringify({ action:'creative_status', id: material.id, version:material.version, status:'approved',...(preview?{confirmed:true}:{}) }),
  });
  if (!response.ok) throw Error((await response.json()).error || 'Falha ao aprovar.');
  if(preview){
   const result=await response.json(),approved=result.creatives?.find(c=>c.id===material.id&&c.status==='approved'&&c.humanReceipt===true);
   if(!approved)throw Error('Recibo humano não confirmado. Atualize antes de exportar.');
   material.version=approved.updated_at;material.humanReceipt=true;
  }
  material.status = 'approved';
  document.dispatchEvent(new Event('maya-video-saved'));
  tell('Versão aprovada. Confira a oferta e exporte o vídeo.');
});

$('maya-video-tts').onclick = () => operation(async () => {
  tell('Gerando narração da versão salva…');
  const blob = await api({}, { action:'tts', id:material.id, version:material.version });
  resetAudio();
  audioBlob = blob;
  audioUrl = URL.createObjectURL(blob);
  audioElement.src = audioUrl;
  audioElement.hidden = false;
  tell('Narração pronta. Ouça ou reproduza a montagem completa.');
});

function runFrames(seconds, draw, requireVisible = false) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    function tick(now) {
      if (requireVisible && document.hidden) { reject(Error('Mantenha a aba visível durante a exportação.')); return; }
      const elapsed = Math.min(now - start, seconds * 1000);
      draw(elapsed);
      if (elapsed < seconds * 1000) requestAnimationFrame(tick);
      else resolve();
    }
    requestAnimationFrame(tick);
  });
}

async function prepareSound(audioContext, plan, destination) {
  const voice = plan.narration && audioBlob ? await audioContext.decodeAudioData(await audioBlob.arrayBuffer()) : null;
  if (voice?.duration > plan.durationSeconds) throw Error('A narração é mais longa que o vídeo. Aumente a duração das cenas ou reduza o texto.');
  return () => {
    const start = audioContext.currentTime + 0.02;
    if (voice) {
      const source = audioContext.createBufferSource();
      source.buffer = voice;
      source.connect(destination);
      source.start(start);
    }
    if (plan.track !== 'none') {
      const notes = plan.track === 'pulse' ? [220, 293.66, 329.63, 293.66] : [261.63, 329.63, 392, 329.63];
      const beat = plan.track === 'pulse' ? 0.38 : 0.64;
      for (let time = 0, i = 0; time + beat <= plan.durationSeconds; time += beat, i++) {
        const oscillator = audioContext.createOscillator();
        const volume = audioContext.createGain();
        oscillator.frequency.value = notes[i % notes.length];
        oscillator.connect(volume).connect(destination);
        volume.gain.setValueAtTime(0, start + time);
        volume.gain.linearRampToValueAtTime(voice ? 0.025 : 0.055, start + time + 0.04);
        volume.gain.linearRampToValueAtTime(0, start + time + beat);
        oscillator.start(start + time);
        oscillator.stop(start + time + beat);
      }
    }
  };
}

const needsAudio = plan => plan.track !== 'none' || plan.narration && Boolean(audioBlob);
$('maya-video-play').onclick = () => operation(async () => {
  const plan = readPlan();
  if (!plan) throw Error('Revise as cenas antes de reproduzir.');
  const audio = needsAudio(plan) ? new AudioContext() : null;
  try {
    if (audio) {
      await audio.resume();
      (await prepareSound(audio, plan, audio.destination))();
    }
    await runFrames(plan.durationSeconds, ms => paint(plan, ms));
  } finally { await audio?.close(); }
});

async function encodeVideo(plan, facts, loaded, audio) {
  const output = document.createElement('canvas');
  output.width = 720;
  output.height = 1280;
  if (!output.captureStream) throw Error('Este navegador não suporta gravação pelo Canvas.');
  const type = videoRecorderType(globalThis.MediaRecorder, Boolean(audio));
  if (!type) throw Error('Este navegador não suporta exportação em WebM ou MP4.');
  const stream = output.captureStream(24);
  let recording;
  try {
    const target = output.getContext('2d');
    const destination = audio?.createMediaStreamDestination();
    if (destination) destination.stream.getAudioTracks().forEach(track => stream.addTrack(track));
    const playSound = audio ? await prepareSound(audio, plan, destination) : null;
    recording = new MediaRecorder(stream, { mimeType:type, videoBitsPerSecond:2400000 });
    const chunks = [];
    const done = new Promise((resolve, reject) => {
      recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recording.onstop = () => resolve(new Blob(chunks, { type:recording.mimeType }));
      recording.onerror = () => reject(Error('Falha ao gravar o vídeo.'));
    });
    paint(plan, 0, target, loaded, facts);
    recording.start();
    playSound?.();
    await Promise.race([done, runFrames(plan.durationSeconds, ms => paint(plan, ms, target, loaded, facts), true)]);
    if (recording.state !== 'inactive') recording.stop();
    const blob = await done;
    if (!blob.size) throw Error('O navegador retornou um vídeo vazio.');
    return blob;
  } finally {
    if (recording && recording.state !== 'inactive') recording.stop();
    stream.getTracks().forEach(track => track.stop());
  }
}

$('maya-video-export').onclick = () => operation(async () => {
  if(humanPreview&&material?.humanReceipt!==true)throw Error('Reconfirme a versão salva antes de exportar.');
  const plan = material.plan;
  if (plan.narration && !audioBlob) throw Error('Gere a narração desta versão antes de exportar.');
  const audio = needsAudio(plan) ? new AudioContext() : null;
  try {
    if (audio) await audio.resume();
    const params = { id:material.id, version:material.version, export:'1' };
    const data = await api(params);
    const verified = data.products.find(p => p.id === data.material.productId);
    const loaded = await loadMayaImages(data.material.plan.scenes.map(scene => scene.image));
    tell(`Gravando ${plan.durationSeconds} s. Mantenha esta aba visível.`);
    const blob = await encodeVideo(data.material.plan, verified, loaded, audio);
    await api(params);
    const link = document.createElement('a');
    const href = URL.createObjectURL(blob);
    link.href = href;
    link.download = `meccartplace-${verified.id}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    tell('Vídeo da versão aprovada exportado.');
  } finally { await audio?.close(); }
});

operation(async () => {
  const id = new URLSearchParams(location.search).get('video');
  const data = await api(id ? { id } : {});
  products = data.products;
  tts = data.tts;
  $('maya-video-tts-note').textContent = tts ? 'A narração usa apenas o texto salvo nesta versão.' : 'Narração por API indisponível neste ambiente.';
  productSelect.replaceChildren(...products.map(p => new Option(p.name, p.id)));
  if (!products.length) { tell('Nenhum produto visível no catálogo.'); return; }
  await openProduct(data.material?.productId || products.find(p => p.images.length)?.id || products[0].id, data.material);
});
