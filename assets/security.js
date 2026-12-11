(() => {
 const $=id=>document.getElementById(id), node=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
 const fmt=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
 let running=false;
 async function refresh(){
  if(running)return;running=true;$('security-refresh').disabled=true;$('security-status').textContent='Verificando sistemas…';
  try{
   const r=await fetch('/admin/security-status',{cache:'no-store'});if(!r.ok)throw Error('Diagnóstico indisponível.');
   const d=await r.json();$('security-environment').textContent=d.environment;
   const checks=[['Banco de dados',d.checks.database],['Métricas',d.checks.traffic],['Catálogo',d.checks.catalog],['Configuração válida',d.valid],['Imagens referenciadas',d.media],['Registro de automação',d.checks.automation],['Auditoria de publicações',d.auditAvailable]];
   const target=$('security-checks');target.replaceChildren();
   for(const [label,state] of checks){const card=node('div','','security-check');card.append(node('strong',label),node('span',state===true?'Disponível':state===false?'Requer verificação':'Não verificado',state===true?'security-ok':'security-warn'));target.append(card)}
   const history=$('security-history');history.replaceChildren();
   for(const v of d.history){const row=node('tr','');row.append(node('th','Versão '+v.revision),node('td',v.published_at?fmt.format(v.published_at):'Sem data registrada'));history.append(row)}
   if(!d.history.length){const row=node('tr',''),cell=node('td','Nenhuma publicação versionada.');cell.colSpan=2;row.append(cell);history.append(row)}
   $('security-status').textContent='Verificado em '+fmt.format(new Date(d.checkedAt))+' · '+(d.revision===null?'Versão indisponível':'Versão '+d.revision+' · '+d.products+' produtos');
  }catch(e){$('security-status').textContent=e.message;$('security-checks').replaceChildren();$('security-history').replaceChildren()}finally{running=false;$('security-refresh').disabled=false}
 }
 $('security-refresh').onclick=refresh;refresh();
})();