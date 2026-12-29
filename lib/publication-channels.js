import { reviewKey } from '../assets/editorial-paths.js';

export function channelDesk(request){
 const query=new URL(request.url).searchParams;
 const id=reviewKey(query.get('revisao')),facebook=query.get('canal')==='facebook';
 return `<section id="canais-publicacao" class="card panel channel-desk" data-review="${id}">
 <h2>Publicar por canal</h2><p class="hint">Escolha a rede. A prévia não publica e nenhuma peça é enviada em lote.</p>
 <label class="channel-label" for="channel-choice">Canal e formato</label>
 <select class="form-select" id="channel-choice">
  <optgroup label="Envio direto, se liberado"><option value="feed">Instagram · Foto no Feed</option></optgroup>
  <optgroup label="Envio assistido"><option value="facebook"${facebook?' selected':''}>Facebook · Post com link (manual)</option><option value="story">Instagram · Story</option><option value="reel">Instagram · Reel</option><option value="tiktok">TikTok · Vídeo</option><option value="youtube">YouTube · Vídeo ou Short</option><option value="whatsapp">WhatsApp · Canal</option></optgroup>
 </select>
 <div class="channel-next" aria-live="polite" id="channel-next">
  <strong id="channel-mode">${facebook?'Prévia · envio manual':'Envio direto'}</strong><p id="channel-detail">${facebook?'Publicação direta desativada. Use a Meta Business Suite.':'Confira a peça e o link antes do clique final.'}</p>
  <div class="actions">
   <a class="btn btn-primary" id="channel-direct" href="/admin/instagram-feed-preview${id?'?revisao='+id+(facebook?'&amp;canal=facebook':''):facebook?'?canal=facebook':''}">${facebook?'Conferir post do Facebook':'Conferir Feed do Instagram'}</a>
   <a class="btn btn-outline-primary" id="channel-native" target="_blank" rel="noopener noreferrer" hidden></a>
  </div>
 </div>
 ${id?`<details class="route-options" id="channel-manual"><summary>Envio manual desta peça</summary>
  <p class="hint">Copie a legenda e o link da versão liberada. Só registre o envio depois de conferir na rede.</p>
  <div class="actions"><button type="button" id="channel-copy" class="btn btn-outline-primary" disabled>Copiar legenda e link aprovados</button>
   <button type="button" id="channel-record" class="btn btn-outline-secondary" disabled>Registrar envio manual</button></div>
  <p id="channel-manual-status" role="status"></p><textarea id="channel-text" class="form-control" readonly aria-label="Legenda e link aprovados" hidden></textarea>
 </details>`:'<p class="hint">Para trabalhar com uma peça específica, selecione-a em Materiais para liberar.</p>'}
 </section>`;
}
