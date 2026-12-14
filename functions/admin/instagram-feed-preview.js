import { feedArt, instagramFeedPreview, isFeedPreviewOrigin } from '../../lib/instagram-feed-preview.js';

const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'};
const wrap=content=>`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Prévia do Instagram | MECCARTPLACE</title>
<link rel="stylesheet" href="/assets/instagram-feed-preview.css"></head>
<body><main><nav><a href="/admin/publicacao#decisoes-publicacao">Voltar à Sala de Publicação</a></nav>
<h1>Prévia do Feed do Instagram</h1><p class="flag">Somente simulação · Nenhum envio à Meta</p>
<p>Cada prévia usa uma campanha orgânica recém-liberada na vitrine, junto com o link conferido na bio. O cartão da marca não representa uma foto do produto.</p>
${content}</main></body></html>`;
export async function onRequestGet({request,env}){
 if(!isFeedPreviewOrigin(request.url))return new Response(null,{status:404});
 try{
  const rows=await instagramFeedPreview(env.TRAFFIC_DB);
  const blocks=rows.map(row=>`<article><header><small>${esc(row.target)}</small><h2>${esc(row.title)}</h2></header>
   <img src="${esc(row.photo)}" alt="Cartão da marca MECCARTPLACE com aviso de link de afiliado" width="1080" height="1080">
   <h3>Legenda proposta para aprovação</h3><p class="caption">${esc(row.caption)}</p>
   <a href="${esc(row.bio)}">Abrir a página da bio no Preview</a>
   <details><summary>Conferir destino exato</summary>
    <p><strong>Link de afiliado:</strong> <code>${esc(row.affiliate)}</code></p>
    <p><strong>Anúncio conferido:</strong> <code>${esc(row.listing)}</code></p>
   </details></article>`).join('');
  return new Response(wrap(blocks||`<article><h2>Modelo do cartão</h2><p>Nenhuma campanha orgânica recém-liberada está apta à simulação. Aprove uma versão para a vitrine Preview e verifique o link e o limite do piloto na Sala.</p>
   <img src="${feedArt}" alt="Modelo da arte, sem anúncio vinculado" width="1080" height="1080"></article>`),{headers});
 }catch{return new Response(wrap('<p>Não foi possível verificar as campanhas agora. Nenhum material foi enviado.</p>'),{status:503,headers});}
}
