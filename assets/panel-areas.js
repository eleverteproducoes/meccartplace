import { PANEL_PREVIEW } from './panel-navigation-model.js';
// Keep the previous menu and all URLs/IDs. Filter only the wide Preview layout.
const menu=document.getElementById('admin-navigation');
const side=menu?.closest('.sidebar');
if(side&&location.origin===PANEL_PREVIEW){
  const desktop=matchMedia('(min-width: 761px)');
  const areas=[
    ['loja','Loja','M4 9l2-5h12l2 5v11H4zM4 9h16'],
    ['conteudo','Conteúdo','M5 4h14v16H5zM8 9h8M8 13h8'],
    ['dinheiro','Dinheiro','M3 6h18v12H3zM12 9v6'],
    ['ajustes','Ajustes','M4 7h16M4 17h16M9 4v6M15 14v6']
  ];
  const areaOf=a=>{
    const p=a.pathname.replace(/\/$/,''),h=a.hash;
    if(p==='/admin/editor')return h==='#catalogo'?'loja':h==='#midias'?'conteudo':'ajustes';
    if(/^\/admin(\/(ofertas|parceiros|aprovacoes|revisoes))?$/.test(p))return 'loja';
    if(/\/(criativos|vitrine-criativos|publicacao|marketing|conexoes|previews-redes|equipe|sala|recomendacoes)$/.test(p))return 'conteudo';
    if(/\/(financeiro|inteligencia)$/.test(p))return 'dinheiro';
    return 'ajustes';
  };
  const rail=document.createElement('div');
  rail.className='mc-rail';rail.setAttribute('role','group');rail.setAttribute('aria-label','Áreas do painel');
  const show=id=>{
    for(const b of rail.children)b.setAttribute('aria-pressed',String(b.dataset.area===id));
    for(const g of menu.querySelectorAll('details.nav-group')){
      let any=false;
      for(const a of g.querySelectorAll('a')){a.hidden=desktop.matches&&areaOf(a)!==id;any||=!a.hidden;}
      g.hidden=desktop.matches&&!any;
      if(desktop.matches&&any)g.open=true;
      if(!desktop.matches)g.open=g.hasAttribute('data-mc-pinned')||!!g.querySelector('a[aria-current="page"]');
    }
  };
  for(const [id,label,d] of areas){
    const b=document.createElement('button');
    b.type='button';b.dataset.area=id;
    b.innerHTML=`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="${d}"/></svg><span>${label}</span>`;
    b.onclick=()=>show(id);
    rail.append(b);
  }
  side.prepend(rail);
  const sync=()=>{const a=menu.querySelector('a[aria-current="page"]');show(a?areaOf(a):'loja');};
  new MutationObserver(sync).observe(menu,{childList:true,subtree:true,attributeFilter:['aria-current']});
  desktop.addEventListener('change',sync);
  document.documentElement.classList.add('mc-areas');
  sync();
}
