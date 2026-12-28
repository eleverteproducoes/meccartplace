export const normalize = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
export function adminPath(value, origin='https://local.invalid') {
 if(typeof value!=='string'||!value.startsWith('/admin'))return '';
 try {const u=new URL(value,origin);return u.origin===new URL(origin).origin && (u.pathname==='/admin'||u.pathname.startsWith('/admin/')) ? u.pathname+u.search+u.hash : '';}catch{return '';}
}
export function timestamp(value) {
 if(typeof value==='number')return Number.isFinite(value)&&value>0?value:null;
 if(typeof value!=='string'||!value)return null;
 const n=Date.parse(value);return Number.isFinite(n)?n:null;
}
export function attributionHealth(data) {
 if(data?.status!=='available')return null;
 const {total,attributed,unattributed}=data;
 if(![total,attributed,unattributed].every(n=>Number.isSafeInteger(n)&&n>=0)||attributed+unattributed!==total)return null;
 return {total,attributed,unattributed,ratio:total?attributed/total:null};
}
export function linkAlerts(rows,now=Date.now()) {
 if(!Array.isArray(rows))return [];
 return rows.flatMap(x=>{
  const expiry=timestamp(x.expiresAt);
  const reason=x.blocked?'Vínculo bloqueado':expiry&&expiry<=now?'Conferência vencida':!x.confirmed?'Conferência pendente':expiry&&expiry-now<=3*86400000?'Conferência vence em até 3 dias':'';
  return reason?[{title:x.name||x.id,reason,urgent:!!x.blocked||!!(expiry&&expiry<=now),id:x.id}]:[];
 });
}
export function prioritize(tasks) {
 const seen=new Set();
 return tasks.filter(t=>{const key=t.title+'|'+t.url;if(!adminPath(t.url)||seen.has(key))return false;seen.add(key);return true;}).sort((a,b)=>a.rank-b.rank);
}
export function completedSince(items,since) {
 if(!Array.isArray(items)||!since)return null;
 return items.filter(x=>x.state==='recorded'&&timestamp(x.recordedAt)>since).length;
}
