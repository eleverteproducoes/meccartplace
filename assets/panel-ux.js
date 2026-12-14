import {PANEL_PREVIEW,adminModules,panelIntent} from './panel-navigation-model.js';
const path=location.pathname.replace(/\/$/,'');
const node=(tag,value='',c='')=>{const el=document.createElement(tag);el.textContent=value;if(c)el.className=c;return el;};

function mainPage(){
 if(location.origin!==PANEL_PREVIEW||!Object.hasOwn(adminModules,path))return;
 const main=document.querySelector('main'),config=adminModules[path];if(!main)return;
 document.documentElement.classList.add('has-panel-guide');
 const route=main.querySelector('.editorial-route');
 const pageHeader=main.querySelector('.page-header')||main.querySelector('h1');
 if(pageHeader&&!route&&!main.querySelector('[data-panel-standalone]')){
  const guide=node('aside','','panel-guide');
  guide.setAttribute('aria-label','Caminho desta página');
  const text=node('div','','panel-guide-copy');
  text.append(node('strong','Por onde começar'),node('p',config.summary));
  const links=node('nav','','panel-guide-links');links.setAttribute('aria-label','Próximos caminhos');
  for(const [label,href] of config.steps){
   // Guides link only to read/navigation surfaces defined in the registry.
   if(href.startsWith('#')&&!document.getElementById(href.slice(1)))continue;
   const a=node('a',label,'btn btn-outline-secondary');a.href=href;links.append(a);
  }
  guide.append(text,links);pageHeader.after(guide);
 }

 const workspace=main.querySelector('[data-workspace-nav],.studio-tabs');
 let details;
 if(workspace){
  const anchors=[...workspace.querySelectorAll('a[href^="#"]')];
  details=workspace.querySelector('[data-workspace-more]');
  if(!details&&anchors.length>config.primary){
   details=node('details','','workspace-more');
   details.dataset.workspaceMore='';
   const group=node('div','','workspace-more-links');
   details.append(node('summary',config.advanced),group);
   for(const a of anchors.slice(config.primary))group.append(a);
   workspace.append(details);
  }
  workspace.classList.add('panel-workspace-nav');
 }
 function currentTab(){
  if(!workspace||!details)return;
  const active=[...workspace.querySelectorAll('a')].find(a=>a.hash===location.hash)||workspace.querySelector('a[aria-current]');
  if(active&&details.contains(active))details.open=true;
 }
 currentTab();
 window.addEventListener('hashchange',currentTab);
 document.addEventListener('admin-workspace-change',currentTab);
 // The Studio has its own tab state; only bring its existing keyboard navigation into line.
 if(workspace?.classList.contains('studio-tabs'))workspace.addEventListener('keydown',event=>{
  const links=[...workspace.querySelectorAll('a')].filter(a=>!a.closest('details:not([open])'));
  const i=links.indexOf(event.target);if(i<0)return;
  const choice={ArrowLeft:(i+links.length-1)%links.length,ArrowRight:(i+1)%links.length,Home:0,End:links.length-1}[event.key];
  if(choice===undefined)return;
  event.preventDefault();links[choice].click();links[choice].focus({preventScroll:true});
 });

 // Classification is visual only. No handler, confirmation, href, request or disabled state is changed.
 const controls='button,a.btn,input[type="submit"],input[type="button"],input[type="reset"]';
 const roots=[main,...document.querySelectorAll('body > dialog:not(#mc-finder)')];
 function decorate(el){
  if(!el?.matches?.(controls))return;
  const explicit=el.dataset.intent||'';
  const name=el.getAttribute('aria-label')||el.textContent?.trim()||el.value||'';
  const toggles=el.getAttribute('role')==='tab'||el.matches('[aria-selected],[aria-pressed]')||el.type==='reset';
  const kind=panelIntent({label:name,intent:explicit,classes:[...el.classList],filter:toggles,
   navigation:el.tagName==='A',submit:el.tagName==='INPUT'&&el.type==='submit'||el.tagName==='BUTTON'&&el.type==='submit'&&el.form?.method!=='dialog'});
  if(kind&&el.dataset.panelIntent!==kind)el.dataset.panelIntent=kind;
  else if(!kind&&el.hasAttribute('data-panel-intent'))el.removeAttribute('data-panel-intent');
 }
 for(const root of roots)root.querySelectorAll(controls).forEach(decorate);
 const updates=new Set();let rendering=0;
 function add(x){
  if(x.nodeType===1){if(x.matches(controls))updates.add(x);x.querySelectorAll(controls).forEach(e=>updates.add(e));}
 }
 const observer=new MutationObserver(events=>{
  for(const evt of events){
   const target=evt.target.nodeType===3?evt.target.parentElement:evt.target;
   const button=target?.closest(controls);if(button)updates.add(button);
   for(const el of evt.addedNodes)add(el);
  }
  if(updates.size&&!rendering)rendering=requestAnimationFrame(()=>{
   rendering=0;
   for(const el of updates)if(el.isConnected)decorate(el);
   updates.clear();
  });
 });
 for(const root of roots)observer.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','aria-label','aria-pressed','aria-selected','data-intent','value']});
}
mainPage();
