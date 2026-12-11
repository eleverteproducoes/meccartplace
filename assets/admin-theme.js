(() => {
  const root=document.documentElement, key='meccartplace:control-theme:v1';
  const media=matchMedia('(prefers-color-scheme: dark)');
  let preference='light';
  try { const saved=localStorage.getItem(key); if(['light','dark','system'].includes(saved))preference=saved; } catch {}
  function apply() {
    const theme=preference==='system'?(media.matches?'dark':'light'):preference;
    root.dataset.bsTheme=theme;
    root.dataset.controlTheme=theme;
    document.dispatchEvent(new Event('control-theme-change'));
  }
  apply();
  document.addEventListener('DOMContentLoaded',()=>{
    const control=document.getElementById('control-theme');
    if(control){control.value=preference;control.addEventListener('change',()=>{preference=control.value;try{localStorage.setItem(key,preference)}catch{}apply()})}
    function highlight(){
      const links=[...document.querySelectorAll('.sidebar nav a')];
      const path=location.pathname.replace(/\/$/,'')||'/admin';
      const exact=path+location.hash;
      const target=links.find(a=>a.getAttribute('href')===exact)||links.find(a=>a.getAttribute('href').split('#')[0]===path);
      for(const a of links){if(a===target)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
    }
    highlight();window.addEventListener('hashchange',highlight);
  });
  media.addEventListener('change',()=>{if(preference==='system')apply()});
})();
