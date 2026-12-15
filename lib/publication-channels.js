import { reviewKey } from '../assets/editorial-paths.js';

export function channelDesk(request){
 const query=new URL(request.url).searchParams;
 const id=reviewKey(query.get('revisao')),facebook=query.get('canal')==='facebook';
 return `<section id="canais-publicacao" class="card panel channel-desk" data-review="${id}">
 <h2>Publicar por canal</h2>
 <label class="channel-label" for="channel-choice">Canal e formato</label>
 <select class="form-select" id="channel-choice">
  <optgroup label="Envio direto, se liberado"><option value="feed">Instagram · Foto no Feed</option><option value="facebook"${facebook?' selected':''}>Facebook · Post com link</option></optgroup>
  <optgroup label="Envio assistido"><option value="story">Instagram · Story</option><option value="reel">Instagram · Reel</option><option value="tiktok">TikTok · Vídeo</option><option value="youtube">YouTube · Vídeo ou Short</option><option value="whatsapp">WhatsApp · Canal</option></optgroup>
 </select>
 <div class="channel-next clean-card" aria-live="polite" id="channel-next">
  <div class="clean-card-top"><span>Próxima ação</span><strong id="channel-mode" class="clean-badge" data-clean-tone="waiting">Envio direto</strong></div>
  <div id="channel-destination" class="clean-card-value"></div>
  <div class="actions clean-card-actions">
   <a class="btn btn-primary" id="channel-direct" href="/admin/instagram-feed-preview${id?'?revisao='+id+(facebook?'&amp;canal=facebook':''):facebook?'?canal=facebook':''}">${facebook?'Conferir post do Facebook':'Conferir Feed do Instagram'}</a>
   <a class="btn btn-outline-primary" id="channel-native" target="_blank" rel="noopener noreferrer" hidden></a>
   <details class="route-options clean-card-details"><summary>Como funciona</summary><p class="hint" id="channel-detail">Confira a peça e o link antes do clique final.</p><p class="hint">A prévia não publica. Não há envio em lote.</p></details>
  </div>
 </div>
 ${id?`<details class="route-options clean-card-details" id="channel-manual"><summary>Envio manual desta peça</summary>
  <p class="hint">Copie a legenda e o link da versão liberada. Só registre o envio depois de conferir na rede.</p>
  <div class="actions"><button type="button" id="channel-copy" class="btn btn-outline-primary" disabled>Copiar legenda e link aprovados</button>
   <button type="button" id="channel-record" class="btn btn-outline-secondary" disabled>Registrar envio manual</button></div>
  <p id="channel-manual-status" role="status"></p><textarea id="channel-text" class="form-control" readonly aria-label="Legenda e link aprovados" hidden></textarea>
 </details>`:'<p class="hint">Para trabalhar com uma peça específica, selecione-a em Materiais para liberar.</p>'}
 </section>`;
}
