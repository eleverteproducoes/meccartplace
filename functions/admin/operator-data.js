import { dailyQueue } from '../../lib/operator-queue.js';

export async function onRequestGet({env}) {
 if(!env.TRAFFIC_DB)return Response.json({error:'Banco indisponível.'},{status:503});
 return Response.json(await dailyQueue(env.TRAFFIC_DB),{headers:{'Cache-Control':'no-store'}});
}
