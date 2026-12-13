const missing='FROM ai_logs l LEFT JOIN agent_samples s ON s.id=l.id WHERE s.id IS NULL';
const allowed='EXISTS(SELECT 1 FROM store_autopilot_settings WHERE id=1 AND emergency_stop=0)';
const batchSQL=`INSERT OR IGNORE INTO agent_samples(id,agent_id,created_at,status,duration_ms)
 SELECT l.id,l.agent_id,l.created_at,l.status,l.duration_ms ${missing} AND ${allowed} ORDER BY l.created_at DESC,l.id LIMIT 10`;
export const schema=[
 "CREATE TABLE IF NOT EXISTS audit_settings(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 1,last_check INTEGER)",
 "INSERT OR IGNORE INTO audit_settings(id) VALUES(1)",
 "CREATE TABLE IF NOT EXISTS audit_events(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,action TEXT NOT NULL,total INTEGER NOT NULL)",
 `CREATE TRIGGER IF NOT EXISTS audit_recover_v1 AFTER UPDATE OF checked ON job_heartbeat
 WHEN NEW.id=1 AND NEW.checked>OLD.checked AND EXISTS(SELECT 1 FROM audit_settings WHERE id=1 AND enabled=1 AND (last_check IS NULL OR last_check<=NEW.checked-240000)) AND ${allowed}
 BEGIN
 UPDATE audit_settings SET last_check=NEW.checked WHERE id=1;
 ${batchSQL};
 INSERT INTO audit_events(at,action,total) SELECT NEW.checked,'auto',changes() WHERE changes()>0;
 END`
];
export async function configure(db,action,version,now){
 if(!Number.isSafeInteger(version)||!['enable','disable','repair'].includes(action))return false;
 if(action==='repair'){
  const [r]=await db.batch([
   db.prepare(batchSQL.replace('ORDER BY', 'AND EXISTS(SELECT 1 FROM audit_settings WHERE id=1 AND version=?) ORDER BY')).bind(version),
   db.prepare("INSERT INTO audit_events(at,action,total) SELECT ?,'manual',changes() WHERE changes()>0").bind(now)
  ]);
  return r.meta.changes>0;
 }
 const [r]=await db.batch([
  db.prepare(`UPDATE audit_settings SET enabled=?,version=version+1 WHERE id=1 AND version=? AND enabled!=? AND (?=0 OR ${allowed})`).bind(Number(action==='enable'),version,Number(action==='enable'),Number(action==='enable')),
  db.prepare('INSERT INTO audit_events(at,action,total) SELECT ?,?,0 WHERE changes()>0').bind(now,action)
 ]);
 return r.meta.changes>0;
}
export const checks=[
 ['scheduled','Agendador','Confira o último sinal e o histórico de execuções.','/admin/automacoes#saude-worker',"SELECT CASE WHEN EXISTS(SELECT 1 FROM job_heartbeat WHERE id=1 AND checked>=?) THEN 0 ELSE 1 END n"],
 ['missing','Registros de desempenho ausentes','Recomponha as métricas disponíveis no diário.','/admin/equipe#desempenho','SELECT count(*) n '+missing],
 ['mismatch','Divergências no diário','Compare agente, horário e situação antes de alterar o histórico.','/admin/equipe#diario','SELECT count(*) n FROM ai_logs l JOIN agent_samples s ON l.id=s.id WHERE s.agent_id IS NOT l.agent_id OR s.created_at IS NOT l.created_at OR s.status IS NOT l.status OR s.duration_ms IS NOT l.duration_ms'],
 ['leases','Reservas de execução vencidas','Confira se a tarefa terminou. O agendador pode reutilizar reservas expiradas.','/admin/automacoes#execucoes','SELECT count(*) n FROM ai_agent_leases WHERE expires<?'],
 ['marketing','Criativos com campanha ausente','Confira o vínculo antes de publicar.','/admin/marketing#campanhas',"SELECT count(*) n FROM ai_creatives c LEFT JOIN marketing_campaigns m ON m.id=c.campaign_id WHERE c.campaign_id!='' AND m.id IS NULL AND c.status NOT IN ('cancelled','published','rejected')"],
 ['finance','Lançamentos sem campanha correspondente','Revise o vínculo com a campanha original.','/admin/financeiro#lancamentos',`SELECT count(*) n FROM finance_entries e LEFT JOIN finance_commission_sources s ON e.id=s.entry_id LEFT JOIN finance_expense_sources x ON x.entry_id=e.id LEFT JOIN marketing_campaigns c ON c.id=coalesce(s.campaign_id,x.campaign_id) WHERE coalesce(s.campaign_id,x.campaign_id,'')!='' AND c.id IS NULL AND e.status!='cancelled'`],
 ['cash','Movimentações sem data de caixa','Confira os comprovantes antes de corrigir datas.','/admin/financeiro#lancamentos',"SELECT count(*) n FROM finance_entries WHERE status IN ('received','paid') AND coalesce(cash_date,'')=''"]
];
export async function inspect(db,now){
 const results=await Promise.all(checks.map(async ([key,title,tip,href,sql])=>{
  let count=null;
  try{const stmt=db.prepare(sql);count=(await (sql.includes('?')?stmt.bind(now-900000):stmt).first()).n}catch{}
  return {key,title,tip,href,count};
 }));
 const [config,events]=await db.batch([
 db.prepare("SELECT a.*,s.emergency_stop FROM audit_settings a LEFT JOIN store_autopilot_settings s ON s.id=1 WHERE a.id=1"),
 db.prepare('SELECT * FROM audit_events ORDER BY id DESC LIMIT 20')]);
 return {now,results,config:config.results[0],events:events.results};
}