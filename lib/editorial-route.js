import {studioHref,reviewQueue,publicationHref,linkHref} from '../assets/editorial-paths.js';
const steps=[
 ['studio',studioHref,'Preparar','No Estúdio da Maya'],
 ['review',reviewQueue,'Revisar','Na fila de Marketing'],
 ['publication',publicationHref(),'Liberar','Na Sala de Publicação'],
];
export const editorialStyles='<link rel="stylesheet" href="/assets/editorial-route.css">';
export function editorialRoute(active){
 const map=steps.map(([id,url,title,note],i)=>{
  const selected=active===id||(active==='links'&&id==='publication');
  return `<li><a href="${url}"${selected?' aria-current="step"':''}><b aria-hidden="true">${i+1}</b><span><strong>${title}</strong><small>${selected&&active==='links'?'Conferência do link':note}</small></span></a></li>`;
 }).join('');
 const hint={
  studio:'Prepare a peça e envie para revisão. O Estúdio não publica.',
  review:'Decida sobre a versão à sua frente. A Sala mostra o que já pode avançar.',
  publication:'Resolva a pendência indicada no material, sem trocar de campanha ou de loja.',
  links:'Registrar o link e conferir o destino são passos diferentes. Nenhum dos dois publica.',
 };
 return `<nav class="editorial-route" aria-label="Etapas de publicação"><p class="route-kicker">Fluxo de publicação</p><ol>${map}</ol>
  <p class="route-hint">${hint[active]||''}${active==='links'?` <a href="${linkHref()}">Abrir conferência de links</a>.`:''}</p></nav>`;
}
