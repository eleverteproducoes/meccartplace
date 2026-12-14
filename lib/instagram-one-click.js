import { LINK_GUARD_PREVIEW } from './affiliate-link-guard.js';
import { automaticVitrine } from './automatic-publication.js';
import { buildFeedPreview,feedArt } from './instagram-feed-preview.js';
import { reviewHandle } from './review-dedupe.js';
import { instagramFeedPublisher } from './instagram-inbox.js';

const artHash='76d4eab833effb902311eb8cfb8ebb0c46980a15bca56e5e620d48a89d26179a';
const week=7*24*60*60*1000;
const brandBio='https://meccartplace.pages.dev/links';
const image=LINK_GUARD_PREVIEW+feedArt+'?v='+artHash;
const value=(status,message,extra={})=>({status,message,...extra});

async function ensure(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS instagram_feed_attempts (
  campaign_id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, fingerprint TEXT NOT NULL, started_at INTEGER NOT NULL,
  state TEXT NOT NULL, container TEXT NOT NULL DEFAULT '', media TEXT NOT NULL DEFAULT '', permalink TEXT NOT NULL DEFAULT '')`).run();
}
function state(row){
 if(!row)return null;
 if(row.state==='published')return value('published','Publicado no Feed: a Meta retornou o identificador do post.',{permalink:row.permalink||'',media:row.media});
 if(row.state==='not-sent')return value('blocked','A peça não foi enviada. Confira a versão antes de tentar outro material.');
 return value('uncertain','Já existe uma tentativa sem confirmação final. Confira o perfil antes de qualquer novo envio.');
}
export function sameBio(a,b){
 const x=URL.parse(a||''),y=URL.parse(b||'');
 return Boolean(x&&y&&x.protocol==='https:'&&!x.username&&!x.password&&x.href===y.href);
}
async function bioRoute(website,packet){
 if(sameBio(website,packet.affiliate))return 'direct';
 if(!sameBio(website,brandBio))return '';
 const response=await fetch(brandBio,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5500)});
 if(!response.ok)return '';
 let exact=false;
 const transformed=new HTMLRewriter().on('a[data-editorial-product]',{element(e){
  if(e.getAttribute('data-editorial-product')===packet.productId&&sameBio(e.getAttribute('href'),packet.affiliate))exact=true;
 }}).transform(response);
 await transformed.text();
 return exact?'catalog':'';
}
async function verifyImage(){
 const response=await fetch(image,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});
 if(!response.ok||!response.headers.get('Content-Type')?.startsWith('image/jpeg'))return false;
 const bytes=new Uint8Array(await response.arrayBuffer());
 if(bytes.length>400000||bytes[0]!==255||bytes[1]!==216)return false;
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')===artHash;
}
export async function feedPacket(db,id,version,{now=Date.now(),list=automaticVitrine}={}){
 const c=(await list(db,{now,details:true})).find(c=>c.id===id&&c.version===version);
 const p=buildFeedPreview(c);
 if(!p)return null;
 return {...p,id,version,campaign:c.campaignId,productId:c.productId};
}
async function manualReceipt(db,campaign){
 return db.prepare('SELECT 1 FROM publication_review_receipts WHERE campaign_id=? LIMIT 1').bind(campaign).first();
}
export async function oneClick(env,{id,version,seen='',send=false},deps={}){
 const db=env.TRAFFIC_DB, now=deps.now??Date.now();
 const read=deps.read??((id,version)=>feedPacket(db,id,version,{now:deps.now??Date.now()}));
 const connection=deps.connection??instagramFeedPublisher;
 const verify=deps.bio??bioRoute;
 const art=deps.art??verifyImage;
 await ensure(db);
 const prior=await db.prepare('SELECT * FROM instagram_feed_attempts WHERE proposal_id=? ORDER BY started_at DESC LIMIT 1').bind(id).first();
 if(prior)return state(prior);
 const p=await read(id,version);
 if(!p)return value('blocked','O material não está mais elegível. Confira a revisão, a vitrine e o link aprovado.');
 const attempt=await db.prepare('SELECT * FROM instagram_feed_attempts WHERE campaign_id=?').bind(p.campaign).first();
 if(attempt)return state(attempt);
 if(await manualReceipt(db,p.campaign))return value('manual','Já existe um envio manual registrado para a campanha. Confira no Instagram antes de usar outro envio.');
 const active=await db.prepare(`SELECT 1 FROM instagram_feed_attempts WHERE started_at>? AND state!='not-sent' LIMIT 1`).bind(now-week).first();
 if(active)return value('blocked','Ritmo do piloto: apenas uma publicação pelo app a cada 7 dias.');
 const publisher=await connection(env).catch(()=>null);
 if(!publisher)return value('connection','Não consegui confirmar os acessos de publicação de @meccartplace na Meta.');
 const path=await verify(publisher.website,p).catch(()=> '');
 if(!path)return value('bio','O link público da bio não leva a este anúncio conferido. A publicação fica bloqueada.');
 const caption=path==='direct'?p.caption.replace(/No nosso perfil, toque no link da bio e procure por .+\.$/u,'Confira o anúncio no link da bio.'):p.caption;
 const fingerprint=await reviewHandle(JSON.stringify([id,version,p.campaign,p.affiliate,p.listing,publisher.website,path,caption,artHash]));
 if(!send)return value('ready','Pronto para publicar no Feed de @meccartplace.',{caption,fingerprint});
 if(seen!==fingerprint)return value('changed','A legenda ou o destino mudou. Reabra a prévia antes de publicar.');
 if(!await art().catch(()=>false))return value('blocked','A imagem aprovada não está disponível para a Meta. Nenhum envio foi feito.');
 // Atomic lock survives refreshes, double-clicks and an unclear response from Meta.
 const claim=await db.prepare(`INSERT OR IGNORE INTO instagram_feed_attempts(campaign_id,proposal_id,fingerprint,started_at,state)
   SELECT ?,?,?,?,'preparing' WHERE NOT EXISTS(SELECT 1 FROM publication_review_receipts WHERE campaign_id=?)
   AND NOT EXISTS(SELECT 1 FROM instagram_feed_attempts WHERE started_at>? AND state!='not-sent')`)
   .bind(p.campaign,id,fingerprint,now,p.campaign,now-week).run();
 if(!claim.meta.changes)return value('blocked','Outro envio ou registro já existe. Atualize o status; nada foi reenviado.');
 const notSent=()=>db.prepare("UPDATE instagram_feed_attempts SET state='not-sent' WHERE campaign_id=? AND fingerprint=? AND state='preparing'").bind(p.campaign,fingerprint).run();
 let container;
 try{
  container=await publisher.prepare(image,caption);
  if(!/^\d{1,30}$/.test(container))throw Error('container');
  const next=await read(id,version);
  if(!next||next.affiliate!==p.affiliate||next.listing!==p.listing||next.caption!==p.caption||next.campaign!==p.campaign||
   await manualReceipt(db,p.campaign)||await verify(publisher.website,next).catch(()=>'')!==path){
   await notSent();return value('changed','A peça ou o destino mudou durante a checagem. Nenhuma publicação foi feita.');
  }
 }catch{
  await notSent();return value('blocked','A Meta não concluiu a preparação da imagem. Nenhum pedido de publicação foi feito.');
 }
 const started=await db.prepare("UPDATE instagram_feed_attempts SET state='sending', container=? WHERE campaign_id=? AND fingerprint=? AND state='preparing'")
  .bind(container,p.campaign,fingerprint).run();
 if(!started.meta.changes)return value('blocked','O registro de tentativa mudou. Nenhuma nova publicação foi solicitada.');
 let media;
 try{
  media=await publisher.send(container);
  if(!/^\d{1,30}$/.test(media))throw Error('media');
 }catch{
  return value('uncertain','A Meta não confirmou o resultado. Não repita: confira o perfil da marca primeiro.');
 }
 const permalink=await publisher.permalink(media).catch(()=>'');
 await db.prepare("UPDATE instagram_feed_attempts SET state='published',media=?,permalink=? WHERE campaign_id=? AND fingerprint=? AND state='sending'")
  .bind(media,permalink,p.campaign,fingerprint).run();
 return value('published','Publicado no Feed: a Meta retornou o identificador do post.',{media,permalink});
}
