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
  // Keep the inline live region as the accessible announcement for visual toasts.
  let toastStack;
  const toastTimers = new Map();

  function removeToast(toast) {
    clearTimeout(toastTimers.get(toast));
    toastTimers.delete(toast);
    toast.remove();
  }

  function setFeedback(id, message, tone = '') {
    const status = document.getElementById(id);
    if (!status) return;
    status.classList.toggle('admin-loading', tone === 'loading');
    status.textContent = message || '';
    if (!message || !['success', 'error', 'info'].includes(tone)) return;

    if (!toastStack) {
      toastStack = document.createElement('div');
      toastStack.className = 'admin-toasts';
      toastStack.setAttribute('aria-hidden', 'true');
      document.body.append(toastStack);
    }
    const duplicate = [...toastStack.children].find(toast => toast.textContent === message);
    if (duplicate) removeToast(duplicate);
    if (toastStack.childElementCount >= 3) removeToast(toastStack.firstElementChild);
    const toast = document.createElement('div');
    toast.className = 'admin-toast is-' + tone;
    toast.textContent = message;
    toastStack.append(toast);
    toastTimers.set(toast, setTimeout(() => removeToast(toast), tone === 'error' ? 6500 : 4200));
  }

  function showSkeleton(id) {
    const region = document.getElementById(id);
    if (!region || region.childElementCount) return () => {};
    region.classList.add('admin-skeleton');
    region.setAttribute('aria-busy', 'true');
    return () => {
      region.classList.remove('admin-skeleton');
      region.removeAttribute('aria-busy');
    };
  }

  window.adminFeedback = { set: setFeedback, skeleton: showSkeleton };
  apply();
  document.addEventListener('DOMContentLoaded',()=>{
    const control=document.getElementById('control-theme');
    if(control){control.value=preference;control.addEventListener('change',()=>{preference=control.value;try{localStorage.setItem(key,preference)}catch{}apply()})}
    function highlight(){
      const links=[...document.querySelectorAll('.sidebar nav a')];
      const path=location.pathname.replace(/\/$/,'')||'/admin';
      const exact=path+location.hash;
      const studioAliases={ '#importar':'#catalogo','#aparencia':'#conteudo','#seo':'#conteudo','#versoes':'#conteudo'};const mapped=path==='/admin/editor'&&studioAliases[location.hash]?path+studioAliases[location.hash]:exact;const target=links.find(a=>a.getAttribute('href')===mapped)||links.find(a=>a.getAttribute('href').split('#')[0]===path);
      for(const a of links){if(a===target)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
    }
    highlight();window.addEventListener('hashchange',highlight);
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
