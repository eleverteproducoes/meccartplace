import { facebookMaterial } from '../../lib/facebook-one-click.js';
import { automaticVitrine } from '../../lib/automatic-publication.js';
import { channelHref,reviewKey } from '../../assets/editorial-paths.js';
import { feedArt, instagramFeedPreview, isFeedPreviewOrigin } from '../../lib/instagram-feed-preview.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'};
const wrap=(content,review,facebook)=>`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${facebook?'Post do Facebook':'Prévia do Instagram'} | MECCARTPLACE</title>
<link rel="stylesheet" href="/assets/instagram-feed-preview.css"><link rel="stylesheet" href="/assets/panel-ux.css"><script src="/assets/obsidian-init.js"></script><script type="module" src="/assets/panel-ux.js"></script><script type="module" src="/assets/instagram-one-click-ui.js"></script></head>
<body><main><nav class="panel-guide" data-panel-standalone aria-label="Caminho desta página">
<a class="btn btn-outline-secondary" href="${esc(channelHref(review,facebook?'facebook':'instagram'))}">Voltar aos canais da Sala</a></nav>
<h1>${facebook?'Publicação com link no Facebook':'Prévia do Feed do Instagram'}</h1><p class="flag">${facebook?'Prévia para revisão · Envio manual pela Meta Business Suite':'A prévia não envia nada · A publicação real exige um clique explícito'}</p>
<p>${facebook?'Revise a legenda editorial e o link exato conferido. A publicação direta pelo app está desativada.':'Cada prévia usa uma campanha orgânica recém-liberada na vitrine, junto com o link conferido na bio. O cartão da marca não representa uma foto do produto.'}</p>
${content}</main></body></html>`;
export async function onRequestGet({request,env}){
 if(!isFeedPreviewOrigin(request.url))return new Response(null,{status:404});
 const q=new URL(request.url).searchParams;
 const review=reviewKey(q.get('revisao'));
 const facebook=q.get('canal')==='facebook';
 if(q.has('revisao')&&!review)return new Response(wrap('<p>Material inválido. Nenhuma outra peça foi selecionada.</p>','',facebook),{status:400,headers});

 try{
  const rows=facebook?(await automaticVitrine(env.TRAFFIC_DB,{details:true})).map(facebookMaterial).filter(Boolean):await instagramFeedPreview(env.TRAFFIC_DB);
  const blocks=rows.filter(row=>!review||row.id===review).map(row=>`<article><header><small>${facebook?'Página vinculada a @meccartplace':esc(row.target)}</small><h2>${esc(row.title)}</h2></header>
   ${facebook?'':`<img src="${esc(row.photo)}" alt="Cartão da marca MECCARTPLACE com aviso de link de afiliado" width="1080" height="1080">`}
   <h3>Legenda proposta para aprovação</h3><p class="caption">${esc(row.caption)}</p>
   ${facebook?'':`<a href="${esc(row.bio)}">Abrir a página da bio no Preview</a>`}
   <details><summary>Conferir destino exato</summary>
    <p><strong>Link de afiliado:</strong> <code>${esc(row.affiliate)}</code></p>
    <p><strong>Anúncio conferido:</strong> <code>${esc(row.listing)}</code></p>
   </details>
   <section class="ig-one-click" data-channel="${facebook?'facebook':'instagram'}" data-id="${esc(row.id)}" data-version="${esc(row.version)}">
    <h3>${facebook?'Publicar na Página':'Publicar no Feed de @meccartplace'}</h3>
    <p class="ig-one-click-status" role="status">Conferindo permissão, campanha e link…</p>
    <div class="ig-final-caption" hidden><strong>Legenda que será enviada</strong><p class="caption"></p></div>
    <button type="button" class="ig-send" hidden>${facebook?'Publicar no Facebook agora':'Publicar no Instagram agora'}</button>
    <a class="ig-permalink" hidden target="_blank" rel="noopener noreferrer">Ver publicação na rede</a>
    <a class="ig-connect" href="/admin/conexoes#canais" hidden>Configurar permissão</a>
   </section></article>`).join('');
  return new Response(wrap(blocks||(facebook?'<article><h2>Nenhum post elegível</h2><p>Libere a peça editorial na vitrine Preview. Legendas que mandam para a bio ou foram escritas para Story/Reel não servem para este formato.</p></article>':`<article><h2>Modelo do cartão</h2><p>Nenhuma campanha orgânica recém-liberada está apta à simulação. Aprove uma versão para a vitrine Preview e verifique o link e o limite do piloto na Sala.</p>
   <img src="${feedArt}" alt="Modelo da arte, sem anúncio vinculado" width="1080" height="1080"></article>`),review,facebook),{headers});
 }catch{return new Response(wrap('<p>Não foi possível verificar as campanhas agora. Nenhum material foi enviado.</p>',review,facebook),{status:503,headers});}
}
