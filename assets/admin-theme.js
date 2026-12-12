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
        const settings=document.querySelector('.sidebar-bottom');
        if(settings)settings.hidden=!expanded;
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
    function markSection() {
      for (const link of document.querySelectorAll('.section-links a')) {
        if (link.hash === location.hash) link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      }
      const target = document.getElementById(location.hash.slice(1));
      if (target?.matches('details')) target.open = true;
    }
    markSection();
    window.addEventListener('hashchange',markSection);

    const finder = document.getElementById('module-search');
    const openFinder = document.getElementById('module-search-open');
    const query = document.getElementById('module-query');
    if (finder && openFinder && query) {
      const entries = [...finder.querySelectorAll('[data-module]')];
      const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
      function filterModules() {
        const words = normalize(query.value.trim()).split(/\s+/);
        for (const item of entries) item.hidden = !words.every(word => normalize(item.textContent).includes(word));
        document.getElementById('module-empty').hidden = entries.some(item => !item.hidden);
      }
      openFinder.hidden = false;
      openFinder.addEventListener('click', () => {
        query.value = '';
        filterModules();
        finder.showModal();
        query.focus();
      });
      query.addEventListener('input', filterModules);
      query.addEventListener('keydown', event => {
        const first = entries.find(item => !item.hidden)?.querySelector('a');
        if (!first) return;
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          first.focus();
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          first.click();
        }
      });
      document.addEventListener('keydown', event => {
        if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
            event.target.closest?.('input,textarea,select,[contenteditable]') ||
            document.querySelector('dialog[open]')) return;
        event.preventDefault();
        openFinder.click();
      });
    }

    const urgent=document.getElementById('agent-urgent');
    if(urgent){
      const alertKey='meccartplace:agent-alerts';
      let seen=[];
      try{seen=JSON.parse(sessionStorage.getItem(alertKey))||[]}catch{}
      async function checkUrgency(){
        if(document.hidden||urgent.open)return;
        try{
          const response=await fetch('/admin/review-data?alerts',{cache:'no-store'});
          if(!response.ok)return;
          const {alerts}=await response.json();
          const fresh=alerts.filter(agent=>!seen.includes(agent.id+':'+agent.status));
          seen=alerts.map(agent=>agent.id+':'+agent.status);
          try{sessionStorage.setItem(alertKey,JSON.stringify(seen))}catch{}
          if(!fresh.length)return;
          const entries=fresh.map(agent=>{
            const item=document.createElement('li');
            item.textContent=agent.name+' · '+(agent.status==='blocked'?'Execução bloqueada':'Falha na execução');
            return item;
          });
          urgent.querySelector('ul').replaceChildren(...entries);
          urgent.showModal();
        }catch{}
      }
      checkUrgency();
      setInterval(checkUrgency,60000);
    }

  });
  media.addEventListener('change',()=>{if(preference==='system')apply()});
})();
