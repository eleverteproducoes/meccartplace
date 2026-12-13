import { dailyQueue, requiresReview } from '../../lib/operator-queue.js';
import { dailyBulletin, readStoreAutopilot } from '../../lib/store-autopilot.js';

export async function onRequestGet({ env }) {
  const db = env.TRAFFIC_DB;
  const headers = { 'Cache-Control': 'no-store' };
  if (!db) return Response.json({ error: 'Banco indisponível.' }, { status: 503, headers });
  const [queue, autopilot] = await Promise.all([dailyQueue(db), readStoreAutopilot(db).catch(() => null)]);
  const bulletin = await dailyBulletin(db, requiresReview, queue.now);
  return Response.json({ ...queue, autopilot, bulletin }, { headers });
}
