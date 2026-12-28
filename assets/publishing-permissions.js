const btn=document.getElementById('pub-meta-check');
const notices={
 disabled:'Publicação direta no Facebook desativada. Use a Meta Business Suite manualmente.',
 app:'O aplicativo da Meta ainda não está configurado no Preview.',
 'not-granted':'A Meta não concluiu o consentimento. A conexão anterior foi preservada.',
 'missing-scope':'A Meta não retornou todas as permissões solicitadas. A conexão anterior foi preservada.',
 'missing-profile':'A Meta não confirmou o perfil ou a Página da marca. A conexão anterior foi preservada.',
 'no-task':'A conta não tem tarefa de criar conteúdo nesta Página. A conexão anterior foi preservada.',
 granted:'A Meta confirmou a nova permissão.',
 kept:'A conexão atual de publicação no Instagram foi mantida.',
};
const q=new URLSearchParams(location.search);
const feedback=[['instagram','pub-meta-status','meta'],['facebook','pub-facebook-status','facebook']];
for(const [,id,key] of feedback){const notice=notices[q.get(key)];if(typeof notice==='string')document.getElementById(id).textContent=notice;}
if(btn)btn.onclick=async()=>{
 btn.disabled=true;
 await Promise.all(feedback.map(async([key,id])=>{
  const log=document.getElementById(id);log.textContent='Conferindo na Meta…';
  try{
   const r=await fetch('/admin/'+key+'-publication-permission',{cache:'no-store'});
   const result=r.ok?await r.json():{};
   log.textContent=result.message||'Não foi possível verificar a permissão.';
  }catch{log.textContent='Não foi possível verificar a permissão.';}
 }));
 btn.disabled=false;
};
