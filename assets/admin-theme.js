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
    const path=location.pathname.replace(/\/$/,'')||'/admin';
    const navigation=document.getElementById('admin-navigation');
    for(const link of navigation?.querySelectorAll('a') ?? []){
      if(link.pathname===path)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }

    const toggle=document.querySelector('.sidebar-toggle');
    if(navigation&&toggle){
      const mobile=matchMedia('(max-width: 760px)');
      function setExpanded(expanded){
        toggle.setAttribute('aria-expanded',String(expanded));
        navigation.hidden=!expanded;
      }
      function adapt(){
        toggle.hidden=!mobile.matches;
        setExpanded(!mobile.matches);
      }
      toggle.addEventListener('click',()=>setExpanded(navigation.hidden));
      navigation.addEventListener('keydown',event=>{
        if(event.key==='Escape'&&mobile.matches){
          setExpanded(false);
          toggle.focus();
        }
      });
      mobile.addEventListener('change',adapt);
      adapt();
    }
  });
  media.addEventListener('change',()=>{if(preference==='system')apply()});
})();
