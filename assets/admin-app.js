const install=document.getElementById('app-install');
const help=document.getElementById('app-help');
const status=document.getElementById('app-status');
const standalone=matchMedia('(display-mode: standalone)');
const preview='https://feature-control-theme.meccartplace.pages.dev';
let promptEvent=null,installed=false;
function update(){
 const app=installed||standalone.matches||navigator.standalone===true;
 install.hidden=app||!promptEvent||!navigator.onLine;
 help.hidden=app||Boolean(promptEvent)&&navigator.onLine;
 status.textContent=!navigator.onLine?'Sem internet. O painel precisa de conexão para abrir dados atuais.':
  app?'App instalado · Preview. Continue usando seu login do painel.':
  'O painel precisa de internet. Dados privados não ficam disponíveis offline.';
}
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();promptEvent=event;update();
});
window.addEventListener('appinstalled',()=>{installed=true;promptEvent=null;update();});
window.addEventListener('online',update);
window.addEventListener('offline',update);
standalone.addEventListener?.('change',update);
install.addEventListener('click',async()=>{
 const request=promptEvent;
 if(!request)return;
 promptEvent=null;install.disabled=true;
 try{
  await request.prompt();
  const result=await request.userChoice;
  if(result?.outcome==='accepted')installed=true;
 }catch{
  // Keep manual install instructions available when the prompt cannot open.
 }finally{install.disabled=false;update();}
});
if(location.origin===preview&&'serviceWorker' in navigator){
 navigator.serviceWorker.register('/assets/admin-app-sw.js',{scope:'/admin',updateViaCache:'none'}).catch(()=>{});
}
update();
