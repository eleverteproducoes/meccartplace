export async function onRequestGet({ env }) {
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco de tráfego ainda não vinculado.' }, { status: 503 });
  const minute = Math.floor(Date.now() / 60000);
  const bucket = Math.floor(minute / 5);
  try {
    const [daily, hourly, recent] = await env.TRAFFIC_DB.batch([
      env.TRAFFIC_DB.prepare('SELECT event, SUM(total) AS total FROM traffic WHERE minute BETWEEN ? AND ? GROUP BY event').bind(minute - 1439, minute),
      env.TRAFFIC_DB.prepare('SELECT CAST(minute / 5 AS INTEGER) AS bucket, event, SUM(total) AS total FROM traffic WHERE minute BETWEEN ? AND ? GROUP BY bucket, event').bind((bucket - 11) * 5, minute),
      env.TRAFFIC_DB.prepare("SELECT COALESCE(SUM(total), 0) AS total FROM traffic WHERE minute BETWEEN ? AND ? AND event = 'view'").bind(minute - 4, minute),
    ]);
    return Response.json({ bucket, daily: daily.results, hourly: hourly.results, recent: recent.results[0].total, updatedAt: Date.now() });
  } catch {
    return Response.json({ error: 'Banco de tráfego indisponível. Confira se a tabela traffic foi criada.' }, { status: 503 });
  }
}
