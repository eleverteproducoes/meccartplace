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

  function setupWorkspace() {
    const nav = document.querySelector('[data-workspace-nav]');
    if (!nav) return;
    const workspace = nav.closest('main');
    const entries = Array.from(nav.querySelectorAll('a[href^="#"]'), link => ({
      link, section: document.getElementById(link.hash.slice(1)),
    })).filter(({ section }) => workspace.contains(section));
    if (entries.length < 2) return;

    const related = Array.from(workspace.querySelectorAll('[data-workspace-for]'));
    for (const entry of entries) {
      entry.panels = [entry.section, ...related.filter(panel => panel.dataset.workspaceFor === entry.section.id)];
    }
    workspace.classList.add('workspace-page');

    let selected;
    function activate(entry) {
      if (selected === entry) return;
      selected = entry;
      const overflow=entry.link.closest('[data-workspace-more]');
      if(overflow)overflow.open=true;
      for (const { link, panels } of entries) {
        const active = link === entry.link;
        if (active) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
        for (const panel of panels) panel.toggleAttribute('data-workspace-inactive', !active);
      }
      if (entry.section instanceof HTMLDetailsElement) entry.section.open = true;
      document.dispatchEvent(new CustomEvent('admin-workspace-change', { detail: entry.section.id }));
    }

    function findTarget(hash) {
      try { return document.getElementById(decodeURIComponent(hash.slice(1))); }
      catch { return null; }
    }

    function followLocation() {
      const target = findTarget(location.hash);
      const entry = target && entries.find(item => item.panels.some(panel => panel.contains(target)));
      activate(entry || entries[0]);
      if (entry && target !== entry.section) target.scrollIntoView({ block: 'start', behavior: 'instant' });
      else if (entry) window.scrollTo({top:0,behavior:'instant'});
    }

    function show(id, { scroll = false } = {}) {
      const entry = entries.find(item => item.section.id === id);
      if (!entry) return;
      if (location.hash !== entry.link.hash) history.pushState(null, '', entry.link.hash);
      const focusWasInPanel = selected?.panels.some(panel => panel.contains(document.activeElement));
      activate(entry);
      if (scroll) {
        entry.section.setAttribute('tabindex', '-1');
        entry.section.focus({ preventScroll: true });
        entry.section.scrollIntoView({ block: 'nearest' });
      } else if (focusWasInPanel) {
        entry.link.focus({ preventScroll: true });
      }
    }

    nav.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const entry = entries.find(item => item.link === event.target.closest('a'));
      if (!entry) return;
      event.preventDefault();
      show(entry.section.id);
    });
    nav.addEventListener('keydown', event => {
      const visible=entries.filter(entry=>!entry.link.closest('details:not([open])'));
      const index = visible.findIndex(entry => entry.link === event.target);
      if (index < 0) return;
      const next = { ArrowLeft: (index + visible.length - 1) % visible.length, ArrowRight: (index + 1) % visible.length,
        Home: 0, End: visible.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const entry = visible[next];
      show(entry.section.id);
      entry.link.focus();
    });
    window.adminWorkspace = { show };
    followLocation();
    window.addEventListener('hashchange', followLocation);
    window.addEventListener('popstate', followLocation);
  }

  window.adminFeedback = { set: setFeedback, skeleton: showSkeleton };
  apply();
  document.addEventListener('DOMContentLoaded',()=>{
    setupWorkspace();
    const control=document.getElementById('control-theme');
    if(control){control.value=preference;control.addEventListener('change',()=>{preference=control.value;try{localStorage.setItem(key,preference)}catch{}apply()})}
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


/* Design Engineering Shortcuts */
(() => {
  let chord = '', timer = 0;
  const routes = { v: '/admin', p: '/admin/inteligencia', o: '/admin/ofertas', a: '/admin/automacoes', c: '/admin/editor#catalogo', s: '/admin/sala' };
  document.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName;
    if (e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
    const k = e.key.toLowerCase();
    if (chord === 'g' && routes[k]) { e.preventDefault(); chord = ''; location.href = routes[k]; return; }
    if (k === 'g') { chord = 'g'; clearTimeout(timer); timer = setTimeout(() => chord = '', 900); }
    else chord = '';
  });
})();
