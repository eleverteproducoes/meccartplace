// Private editorial drafts. No catalog, external calls or publication credentials.
const topics = [
 ['Perfumes','Quanto custa cada ml?', 'Divida o preço pelo volume.','R$ 120 por 60 ml dá R$ 2 por ml. Compare a mesma fragrância e concentração.'],
 ['Áudio','Seu fone dura a viagem toda?', 'Separe a autonomia dos fones da carga extra do estojo.','Para uma viagem sem pausas, confira a duração por carga no modo que você usa.'],
 ['Informática','O teclado cabe na sua mesa?', 'Marque a largura do teclado com fita.','Agora mova o mouse como de costume. Sobrou espaço para o movimento inteiro?'],
 ['Acessórios','O cabo chega até o sofá?', 'Meça o trajeto da tomada até sua mão com um barbante.','Inclua as curvas atrás dos móveis e deixe folga antes de escolher o comprimento.'],
 ['Celulares','Duas capas parecem iguais. Qual serve?', 'Abra as informações do aparelho e anote o modelo completo.','Compare o código, o recorte das câmeras e a posição dos botões.'],
 ['Organização','Sua mochila comporta o notebook?', 'Meça o aparelho fechado, incluindo a espessura.','Compare com as medidas internas do compartimento e a abertura do zíper.'],
 ['Compras','O desconto compensa o frete?', 'Some produto e entrega antes de comparar.','Exemplo fictício. R$ 80 mais R$ 25 de frete custa mais que R$ 99 com frete grátis.']
];
const day=86400000;
export function draft(index, lead){
 const [topic,question,action,example]=topics[index];
 return {topic,question,action,example,lead};
}
export async function cycle(db,now=Date.now()){
 const slot=Math.floor((now-3*3600000)/day);
 await db.batch([
  db.prepare("CREATE TABLE IF NOT EXISTS editorial_clock(id INTEGER PRIMARY KEY,seen INTEGER,state TEXT)"),
  db.prepare("CREATE TABLE IF NOT EXISTS editorial_drafts(slot INTEGER PRIMARY KEY,topic_id INTEGER UNIQUE,created INTEGER,body TEXT,decision TEXT DEFAULT 'pending')")
 ]);
 const pulse=state=>db.prepare("INSERT INTO editorial_clock VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen,state=excluded.state WHERE excluded.seen>=seen").bind(now,state).run();
 const settings=await db.prepare('SELECT emergency_stop FROM store_autopilot_settings WHERE id=1').first();
 if(settings?.emergency_stop!==0)return pulse('paused');
 const rows=(await db.prepare('SELECT slot,decision,topic_id FROM editorial_drafts ORDER BY slot DESC LIMIT 90').all()).results;
 if(rows.some(r=>r.slot===slot))return pulse('done');
 const counts={question:0,action:0};
 for(const r of rows)if(Object.hasOwn(counts,r.decision))counts[r.decision]++;
 const lead=counts.action>=2+counts.question?'action':'question';
 const index=topics.findIndex((_,i)=>!rows.some(r=>r.topic_id===i));
 if(index<0)return pulse('complete');
 await db.prepare(`INSERT OR IGNORE INTO editorial_drafts(slot,created,body,topic_id)
 SELECT ?,?,?,? WHERE (SELECT emergency_stop FROM store_autopilot_settings WHERE id=1)=0
 AND (SELECT COUNT(*) FROM editorial_drafts WHERE decision='pending')<3
 `)
 .bind(slot,now,JSON.stringify(draft(index,lead)),index).run();
 const saved=await db.prepare('SELECT slot FROM editorial_drafts WHERE slot=?').bind(slot).first();
 return pulse(saved?'done':'pending');
}
