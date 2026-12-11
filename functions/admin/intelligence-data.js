import { collect,ensureReports } from '../../lib/intelligence.js';
export async function onRequestGet({env}){
 try{const snapshot=await collect(env);await ensureReports(env.TRAFFIC_DB);const {results}=await env.TRAFFIC_DB.prepare('SELECT id,created FROM intelligence_reports ORDER BY created DESC LIMIT 14').all();return Response.json({...snapshot,reports:results})}catch{return Response.json({error:'Diagnóstico indisponível.'},{status:503})}
}