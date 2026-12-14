import { campaignId, validDate } from '../../assets/marketing-model.js';
import { ensureMarketing } from '../../lib/marketing.js';

export const PREVIEW = 'https://feature-control-theme.meccartplace.pages.dev';
const partners=['mercadolivre','magalu','shopee'], statuses=['approved','pending','reversed'];
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status=400)=>json({error},status);
const labelOf=v=>typeof v==='string'&&/^[\p{L}\p{N}_-][\p{L}\p{N} ._-]{0,79}$/u.test(v.normalize('NFC').trim())?v.normalize('NFC').trim():'';
const referenceOf=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/.test(v);
const hash=async v=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function readLimit(request,max){
 const reader=request.body?.getReader(); if(!reader)return null;
 let size=0, buffer=''; const decoder=new TextDecoder('utf-8',{fatal:true});
 try{for(;;){
  const {done,value}=await reader.read();
  if(done)return JSON.parse(buffer+decoder.decode());
  size+=value.byteLength;if(size>max)return null;buffer+=decoder.decode(value,{stream:true});
 }}catch{return null;}finally{await reader.cancel().catch(()=>{});}
}
export async function ensureAffiliateReconciliation(db){
 await ensureMarketing(db);
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS affiliate_campaign_labels(partner TEXT NOT NULL,label TEXT NOT NULL,campaign_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,PRIMARY KEY(partner,label))`),
  db.prepare(`CREATE TABLE IF NOT EXISTS affiliate_commissions(partner TEXT NOT NULL,reference_hash TEXT NOT NULL,label TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('approved','pending','reversed')),amount_cents INTEGER NOT NULL CHECK(amount_cents>=0),
    reported_on TEXT NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(partner,reference_hash))`),
  db.prepare('CREATE INDEX IF NOT EXISTS affiliate_commissions_label ON affiliate_commissions(partner,label,status)'),
 ]);
}
const metrics=['approved','pending','reversed'].flatMap(x=>[
 `COALESCE(SUM(CASE WHEN a.status='${x}' THEN a.amount_cents END),0) AS ${x}Cents`,
 `COUNT(CASE WHEN a.status='${x}' THEN 1 END) AS ${x}Count`
]);
export async function onRequestGet({env,request}){
 if(new URL(request.url).origin!==PREVIEW)return fail('Disponível apenas no Preview.',404);
 try{
  const db=env.TRAFFIC_DB;await ensureAffiliateReconciliation(db);
  const [m,c]=await db.batch([
   db.prepare(`SELECT l.partner,l.label,l.campaign_id AS campaignId,c.name AS campaignName,${metrics.join(',')}
    FROM affiliate_campaign_labels l JOIN marketing_campaigns c ON c.id=l.campaign_id
    LEFT JOIN affiliate_commissions a ON a.partner=l.partner AND a.label=l.label
    GROUP BY l.partner,l.label,l.campaign_id,c.name ORDER BY l.created_at DESC,l.partner,l.label`),
   db.prepare('SELECT id,name FROM marketing_campaigns ORDER BY date DESC,created DESC'),
  ]);
  const mappings=m.results||[];
  const totals=Object.fromEntries(statuses.flatMap(x=>['Cents','Count'].map(s=>[x+s,mappings.reduce((n,r)=>n+r[x+s],0)])));
  return json({mappings,campaigns:c.results||[],totals,partners});
 }catch{return fail('Conciliação indisponível.',503);}
}
function importRows(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>40)return null;
 const seen=new Set(); const today=new Date().toISOString().slice(0,10);
 const normalized=[];
 for(const row of rows){
  const {partner,reference,status,amountCents,reportedOn}=row||{},label=labelOf(row?.label), key=partner+'|'+reference;
  if(!partners.includes(partner)||!label||!referenceOf(reference)||!statuses.includes(status)||
     !Number.isSafeInteger(amountCents)||amountCents<0||amountCents>100000000||
     !validDate(reportedOn)||reportedOn>today||seen.has(key))return null;
  seen.add(key);normalized.push({partner,reference,status,amountCents,reportedOn,label});
 }
 return normalized;
}
export async function onRequestPost({env,request}){
 if(new URL(request.url).origin!==PREVIEW)return fail('Disponível apenas no Preview.',404);
 if(request.headers.get('Origin')!==PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return fail('Origem ou formato inválido.',403);
 const payload=await readLimit(request,20000);
 if(!payload||!['link','import'].includes(payload.action))return fail('Confira os dados enviados.');
 try{
  const db=env.TRAFFIC_DB;await ensureAffiliateReconciliation(db);const now=Date.now();
  if(payload.action==='link'){
   const {partner,campaignId:id}=payload,label=labelOf(payload.label);
   if(!partners.includes(partner)||!label||!campaignId(id))return fail('Confira campanha, parceiro e etiqueta.');
   await db.prepare('INSERT OR IGNORE INTO affiliate_campaign_labels(partner,label,campaign_id,created_at) SELECT ?,?,id,? FROM marketing_campaigns WHERE id=?').bind(partner,label,now,id).run();
   const saved=await db.prepare('SELECT campaign_id FROM affiliate_campaign_labels WHERE partner=? AND label=?').bind(partner,label).first();
   return saved?.campaign_id===id?json({ok:true}):fail('Campanha não encontrada ou etiqueta vinculada a outra campanha.',409);
  }
  const rows=importRows(payload.rows);
  if(!rows)return fail('Confira até 40 linhas, sem repetir referências nem incluir dados pessoais.');
  const batch=JSON.stringify(await Promise.all(rows.map(async({reference,...row})=>({...row,key:await hash(row.partner+'|'+reference)}))));
  const scope=`WITH incoming AS (
    SELECT json_extract(value,'$.partner') p,json_extract(value,'$.key') k,json_extract(value,'$.label') l,
      json_extract(value,'$.status') s,json_extract(value,'$.amountCents') a,json_extract(value,'$.reportedOn') d FROM json_each(?)
    ), invalid AS (
    SELECT 1 FROM incoming i LEFT JOIN affiliate_campaign_labels l ON i.p=l.partner AND i.l=l.label
      LEFT JOIN affiliate_commissions a ON i.p=a.partner AND i.k=a.reference_hash
    WHERE l.label IS NULL OR (a.label IS NOT NULL AND a.label<>i.l)
  )`;
  const [invalid,result]=await db.batch([
   db.prepare('SELECT * FROM ('+scope+' SELECT 1 AS invalid FROM invalid LIMIT 1)').bind(batch),
   db.prepare(scope+` INSERT INTO affiliate_commissions(partner,reference_hash,label,status,amount_cents,reported_on,updated_at)
    SELECT p,k,l,s,a,d,? FROM incoming WHERE NOT EXISTS(SELECT 1 FROM invalid)
    ON CONFLICT(partner,reference_hash) DO UPDATE SET status=excluded.status,amount_cents=excluded.amount_cents,
      reported_on=excluded.reported_on,updated_at=excluded.updated_at
    WHERE affiliate_commissions.label=excluded.label AND excluded.reported_on>=affiliate_commissions.reported_on
      AND (affiliate_commissions.status=excluded.status OR affiliate_commissions.status='pending' OR (affiliate_commissions.status='approved' AND excluded.status='reversed'))
      AND (affiliate_commissions.status<>excluded.status OR affiliate_commissions.amount_cents<>excluded.amount_cents OR affiliate_commissions.reported_on<>excluded.reported_on)`).bind(batch,now),
  ]);
  if(invalid.results?.length)return fail('Etiqueta não vinculada ou referência já vinculada a outra etiqueta. Nenhuma linha importada.',409);
  const applied=result.meta?.changes||0;return json({applied,ignored:rows.length-applied});
 }catch{return fail('Não foi possível conciliar os dados.',503);}
}
