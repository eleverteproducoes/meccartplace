import { state } from '../../lib/automation.js';
export async function onRequestGet({env}){try{const s=await state(env.TRAFFIC_DB);const fresh=s.enabled&&s.status==='ok'&&Date.now()-s.finished<3600000;return Response.json({offers:fresh?JSON.parse(s.offers):{}},{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({offers:{}},{headers:{'Cache-Control':'no-store'}});}}
