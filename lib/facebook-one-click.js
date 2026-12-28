import { automaticVitrine } from './automatic-publication.js';
import { facebookFeedPublisher } from './instagram-inbox.js';
import { reviewHandle } from './review-dedupe.js';
import { ensureSocialSendLock } from './social-send-lock.js';

const WEEK=7*86400000, answer=(status,message,extra={})=>({status,message,...extra});
export function facebookMaterial(candidate){
 if(!candidate?.name||!candidate.caption||!candidate.url||!candidate.listing)return null;
 const url=URL.parse(candidate.url);
 if(!url||url.protocol!=='https:'||url.username||url.password)return null;
 if(/https?:\/\/|www\.|\b(?:bio|stories?|reels?|instagram|arraste para cima)\b/iu.test(candidate.caption))return null;
 const caption=['Publicidade | Podemos receber comissão pelo link de afiliado.',candidate.caption.trim()].join('\n\n');
 if([...caption].length>4000)return null;
 return {id:candidate.id,version:candidate.version,title:candidate.name,caption,affiliate:url.href,listing:candidate.listing,campaign:candidate.campaignId};
}
async function read(db,id,version,now){
 const candidate=(await automaticVitrine(db,{now,details:true})).find(c=>c.id===id&&c.version===version);
 return facebookMaterial(candidate);
}
function state(row){
 if(!row.container?.startsWith('facebook:'))return answer('blocked','A campanha já tem tentativa no Instagram. Não reenvie pelo Facebook.');
 if(row.state==='published')return answer('published','Publicado na Página do Facebook. A Meta retornou o identificador.',{permalink:row.permalink||'',media:row.media});
 if(row.state==='not-sent')return answer('blocked','A conexão ou a peça mudou antes do envio. Nenhuma publicação foi feita.');
 return answer('uncertain','Já existe uma tentativa sem confirmação. Confira a Página antes de enviar outro post.');
}
const manual=(db,campaign)=>db.prepare('SELECT 1 FROM publication_review_receipts WHERE campaign_id=? LIMIT 1').bind(campaign).first();
export async function facebookOneClick(env,{id,version,seen='',send=false},deps={}){
 const db=env.TRAFFIC_DB,now=deps.now??Date.now(),lookup=deps.read??((x,v)=>read(db,x,v,deps.now??Date.now()));
 const connect=deps.connection??facebookFeedPublisher;
 await ensureSocialSendLock(db);
 const prior=await db.prepare('SELECT * FROM instagram_feed_attempts WHERE proposal_id=? ORDER BY started_at DESC LIMIT 1').bind(id).first();
 if(prior)return state(prior);
 const p=await lookup(id,version);
 if(!p)return answer('blocked','Não existe uma versão ainda liberada e compatível com o Facebook para este material.');
 const attempt=await db.prepare('SELECT * FROM instagram_feed_attempts WHERE campaign_id=?').bind(p.campaign).first();
 if(attempt)return state(attempt);
 if(await manual(db,p.campaign))return answer('manual','A campanha já tem envio manual registrado. Confira a rede antes de enviar de novo.');
 if(await db.prepare("SELECT 1 FROM instagram_feed_attempts WHERE started_at>? AND state!='not-sent'").bind(now-WEEK).first())
  return answer('blocked','Ritmo do piloto: apenas uma publicação pelo app a cada 7 dias, somando as redes.');
 const fb=await connect(env).catch(()=>null);
 if(!fb)return answer('connection','Publicação direta no Facebook desativada. Use a Meta Business Suite manualmente.');
 const proof=x=>[x.id,x.version,x.campaign,x.caption,x.affiliate,x.listing];
 const fingerprint=await reviewHandle(JSON.stringify(['facebook',fb.page,...proof(p)]));
 if(!send)return answer('ready','Pronto para publicar em '+fb.name+'.',{caption:p.caption,affiliate:p.affiliate,fingerprint});
 if(fingerprint!==seen)return answer('changed','A Página, o material ou o anúncio mudou. Reabra a prévia.');
 const claim=await db.prepare(`INSERT OR IGNORE INTO instagram_feed_attempts(campaign_id,proposal_id,fingerprint,started_at,state,container)
   SELECT ?,?,?,?,'preparing',? WHERE NOT EXISTS(SELECT 1 FROM publication_review_receipts WHERE campaign_id=?)
    AND NOT EXISTS(SELECT 1 FROM instagram_feed_attempts WHERE started_at>? AND state!='not-sent')`)
  .bind(p.campaign,id,fingerprint,now,'facebook:'+fb.page,p.campaign,now-WEEK).run();
 if(!claim.meta.changes)return answer('blocked','Já existe um envio ou tentativa. Nada foi reenviado.');
 let current,connection;
 try{[current,connection]=await Promise.all([lookup(id,version),connect(env)]);}catch{}
 if(!current||JSON.stringify(proof(p))!==JSON.stringify(proof(current))||connection?.page!==fb.page||await manual(db,p.campaign)){
  await db.prepare("UPDATE instagram_feed_attempts SET state='not-sent' WHERE campaign_id=? AND fingerprint=? AND state='preparing'").bind(p.campaign,fingerprint).run();
  return answer('changed','A revisão, o link ou a Página mudou. Não publicamos.');
 }
 const sending=await db.prepare("UPDATE instagram_feed_attempts SET state='sending' WHERE campaign_id=? AND fingerprint=? AND state='preparing'").bind(p.campaign,fingerprint).run();
 if(!sending.meta.changes)return answer('blocked','A tentativa mudou. Nada foi reenviado.');
 let media;
 try{
  media=await connection.send(p.caption,p.affiliate);
  if(!new RegExp('^'+fb.page+'_\\d{1,30}$').test(media))throw Error('malformed');
 }catch{return answer('uncertain','A Meta não confirmou. Confira a Página; não repita o envio.');}
 const permalink=await connection.permalink(media).catch(()=>'');
 await db.prepare("UPDATE instagram_feed_attempts SET state='published',media=?,permalink=? WHERE campaign_id=? AND fingerprint=? AND state='sending'")
  .bind(media,permalink,p.campaign,fingerprint).run();
 return answer('published','Publicado na Página do Facebook. A Meta retornou o identificador.',{media,permalink});
}
