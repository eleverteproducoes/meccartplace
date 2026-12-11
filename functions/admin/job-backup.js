import { ensureJobs } from '../../lib/jobs.js';
export async function onRequestGet({env,request}){
 const id=new URL(request.url).searchParams.get('id');
 if(!id||!/^[a-f0-9-]{36}$/.test(id))return new Response('Cópia inválida',{status:400});
 try{await ensureJobs(env.TRAFFIC_DB);const row=await env.TRAFFIC_DB.prepare('SELECT content,revision FROM job_backups WHERE id=?').bind(id).first();if(!row)return new Response('Cópia indisponível',{status:404});return new Response(row.content,{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="meccartplace-backup-'+row.revision+'.json"'}})}catch{return new Response('Banco indisponível',{status:503})}
}