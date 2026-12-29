const proposalKinds="('organic_editorial','campaign_draft','social_creative')";
const timestamp="(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
const fields=(r,change)=>
 `${r}.id,${r}.kind,${r}.title,${change==='deleted'?"'deleted'":r+'.status'},${r}.created_at,${timestamp},'${change}',${r}.payload_json,
 CASE
  WHEN ${r}.kind='organic_editorial' THEN 'editorial:'||COALESCE(json_extract(${r}.payload_json,'$.productId'),${r}.id)
  WHEN ${r}.kind='campaign_draft' THEN 'oferta:'||COALESCE(json_extract(${r}.payload_json,'$.productId')||':'||json_extract(${r}.payload_json,'$.day'),${r}.id)
  ELSE 'social:'||${r}.id END`;
const studioFields=(r,change)=>`${r}.id,'studio',${r}.title,${change==='deleted'?"'deleted'":r+'.status'},${r}.updated_at,${timestamp},'${change}',
 json_object('productId',${r}.product_id,'campaignId',${r}.campaign_id,'format',${r}.format,
 'headline',${r}.story_headline,'cta',${r}.story_cta,'caption',${r}.caption,'imagePath',${r}.image_url,
 'priceLabel',${r}.price_label,'reel',CASE WHEN json_valid(${r}.reel_script_json) THEN json(${r}.reel_script_json) ELSE NULL END),
 'studio:'||${r}.id`;
const recipient='INSERT INTO publication_timeline_events(proposal_id,kind,title,status,version_at,observed_at,event,payload,topic)';
const allowed=r=>`${r}.kind IN ${proposalKinds} AND json_valid(${r}.payload_json) AND length(${r}.payload_json)<=24000`;
export async function ensurePublicationTimeline(db){
 const ready=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='publication_timeline_studio_delete_v1'").first();
 if(ready)return;
 // All tables and baseline are installed atomically. Historical rows are observations, not inferred actions.
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS publication_timeline_events (
   seq INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id TEXT NOT NULL, kind TEXT NOT NULL,title TEXT NOT NULL,
   status TEXT NOT NULL,version_at INTEGER NOT NULL,observed_at INTEGER NOT NULL,event TEXT NOT NULL,
   payload TEXT NOT NULL,topic TEXT NOT NULL)`),
  db.prepare('CREATE INDEX IF NOT EXISTS publication_timeline_topic ON publication_timeline_events(topic,seq DESC)'),
  db.prepare('CREATE INDEX IF NOT EXISTS publication_timeline_proposal ON publication_timeline_events(proposal_id,seq DESC)'),
  db.prepare(`CREATE TABLE IF NOT EXISTS publication_timeline_sent (
   proposal_id TEXT NOT NULL,seat TEXT NOT NULL,recorded_at INTEGER NOT NULL,caption TEXT NOT NULL,
   affiliate_url TEXT NOT NULL,channel TEXT NOT NULL,PRIMARY KEY(proposal_id,seat))`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS publication_timeline_proposal_insert_v1 AFTER INSERT ON ai_proposals
   WHEN ${allowed('NEW')} BEGIN ${recipient} VALUES(${fields('NEW','created')}); END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS publication_timeline_proposal_update_v1 AFTER UPDATE OF title,status,payload_json ON ai_proposals
   WHEN ${allowed('NEW')} AND (NEW.title<>OLD.title OR NEW.status<>OLD.status OR NEW.payload_json<>OLD.payload_json)
   BEGIN ${recipient} VALUES(${fields('NEW','changed')}); END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS publication_timeline_studio_insert_v1 AFTER INSERT ON ai_creatives
   WHEN length(NEW.reel_script_json)<=24000 BEGIN ${recipient} VALUES(${studioFields('NEW','created')}); END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS publication_timeline_studio_update_v1 AFTER UPDATE OF title,status,caption,story_headline,story_cta,
   price_label,reel_script_json,image_url,campaign_id,product_id,format ON ai_creatives WHEN length(NEW.reel_script_json)<=24000 AND
   (NEW.title<>OLD.title OR NEW.status<>OLD.status OR NEW.caption<>OLD.caption OR NEW.story_headline<>OLD.story_headline OR
    NEW.story_cta<>OLD.story_cta OR NEW.price_label<>OLD.price_label OR NEW.reel_script_json<>OLD.reel_script_json OR
    NEW.image_url<>OLD.image_url OR NEW.campaign_id<>OLD.campaign_id OR NEW.product_id<>OLD.product_id OR NEW.format<>OLD.format)
   BEGIN ${recipient} VALUES(${studioFields('NEW','changed')}); END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS publication_timeline_proposal_delete_v1 AFTER DELETE ON ai_proposals
   WHEN ${allowed('OLD')} BEGIN ${recipient} VALUES(${fields('OLD','deleted')}); END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS publication_timeline_studio_delete_v1 AFTER DELETE ON ai_creatives
   WHEN length(OLD.reel_script_json)<=24000 BEGIN ${recipient} VALUES(${studioFields('OLD','deleted')}); END`),
  db.prepare(`${recipient} SELECT ${fields('p','observed')} FROM ai_proposals p WHERE ${allowed('p')}
   AND NOT EXISTS(SELECT 1 FROM publication_timeline_events e WHERE e.proposal_id=p.id)`),
  db.prepare(`${recipient} SELECT ${studioFields('p','observed')} FROM ai_creatives p WHERE length(p.reel_script_json)<=24000
   AND NOT EXISTS(SELECT 1 FROM publication_timeline_events e WHERE e.proposal_id=p.id)`),
 ]);
}
export const timelineId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value);
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const toText=value=>typeof value==='string'?value.trim().slice(0,2500):Number.isFinite(value)?String(value):'';
const gist=value=>Array.isArray(value)?value.map(x=>[x?.title,x?.url].filter(Boolean).join(' · ')).filter(Boolean).join('\n'):'';
const scenes=value=>Array.isArray(value)?value.map(x=>[x?.time,x?.text||x?.screenText,x?.voice,x?.visual,x?.image,x?.motion].filter(Boolean).join(' · ')).filter(Boolean).join('\n'):'';
const labels={title:'Título',caption:'Legenda',product:'Produto / variante',link:'Link na peça',price:'Preço',photo:'Imagem',hook:'Chamada',cta:'Botão / convite',scenes:'Roteiro',sources:'Fontes',facts:'Informação do produto',audience:'Para quem',caution:'Ressalva',format:'Formato',campaign:'Campanha',day:'Data da oferta'};
export function publicationSnapshot(row){
 let p={};try{p=JSON.parse(row?.payload||'{}')||{};}catch{}
 const media=p.reel||p,plan=media.videoPlan;
 const asMoney=Number.isSafeInteger(p.amount)&&p.amount>0?money.format(p.amount/100):'';
 return Object.fromEntries(Object.entries({
  title:row?.title,caption:p.caption,product:[p.productId,p.variant||p.name].filter(Boolean).join(' · '),
  link:p.link||media.affiliateLink,price:p.priceLabel||asMoney,photo:p.imagePath||p.imageUrl,hook:p.headline||p.storyHeadline,
  cta:p.cta||p.storyCta,scenes:scenes(plan?.scenes||media.scenes||p.scenes),sources:gist(p.sources),
  facts:p.facts,audience:p.fits,caution:p.caution,format:p.format,campaign:p.campaignId,day:p.day,
 }).map(([k,v])=>[k,toText(v)]));
}
export function publicationDiff(before,after){
 if(!before)return [];
 return Object.entries(labels).flatMap(([key,label])=>before[key]!==after[key]?[{key,label,before:before[key],after:after[key]}]:[]);
}
export function displayPublicationEvents(rows,receipts=[],actions=[]){
 // Observed rows give a baseline version, but never a supposed approval timestamp.
 const ascending=[...rows].sort((a,b)=>(a.event==='observed'?a.version_at:a.observed_at)-(b.event==='observed'?b.version_at:b.observed_at)||a.seq-b.seq);
 let last=null,previous=null;
 const timeline=ascending.map(row=>{
  const snapshot=publicationSnapshot(row), changes=publicationDiff(last,snapshot);
  const e={id:'event-'+row.seq,proposalId:row.proposal_id,title:row.title,status:row.status,event:row.event,
   beforeStatus:previous?.status||'',at:row.event==='observed'?row.version_at:row.observed_at,
   decisionTimeKnown:row.event!=='observed',observedAt:row.observed_at,changes,baseline:!last,snapshot};
  last=snapshot;previous=row;return e;
 });
 for(const item of receipts){
  const action=actions.find(a=>a.action!=='instagram_attempt'&&a.subject_id===item.proposal_id&&a.version===String(item.seat)&&a.recorded_at===item.recorded_at&&a.caption===item.caption&&a.affiliate_url===item.affiliate_url&&a.channel===item.channel);
  timeline.push({id:'send-'+item.seat,proposalId:item.proposal_id,status:'recorded',event:'sent',at:item.recorded_at,
   title:item.title||'Envio registrado',caption:item.caption||'',link:item.affiliate_url||'',channel:item.channel||'',
   materialKnown:typeof item.caption==='string'&&Boolean(item.affiliate_url),actor:action?.actor?.slice(0,26)||null,
   receiptFingerprint:action?.fingerprint||null,listing:action?.listing||''});
 }
 for(const a of actions.filter(a=>a.action==='instagram_attempt'))timeline.push({id:'attempt-'+a.fingerprint,proposalId:a.subject_id,event:'attempt',status:a.provider_state||'unknown',
  at:a.recorded_at,title:'Tentativa explícita de envio Instagram',channel:a.channel,caption:a.caption,link:a.affiliate_url,listing:a.listing,actor:a.actor?.slice(0,26)||null,
  receiptFingerprint:a.fingerprint,providerMedia:a.media||'',materialKnown:true});
 return timeline.sort((a,b)=>b.at-a.at||(['sent','attempt'].includes(a.event)?-1:['sent','attempt'].includes(b.event)?1:Number(b.id.slice(6))-Number(a.id.slice(6))));
}
export async function publicationTimelines(db,focus=''){
 await ensurePublicationTimeline(db);
 const [head,pin,legacy]=await Promise.all([
  db.prepare(`SELECT e.*,totals.n AS event_count FROM publication_timeline_events e JOIN (
   SELECT topic,MAX(seq) AS last,COUNT(*) AS n FROM publication_timeline_events GROUP BY topic
  ) totals ON e.seq=totals.last ORDER BY e.observed_at DESC,e.version_at DESC,e.seq DESC LIMIT 150`).all(),
  timelineId(focus)?db.prepare('SELECT topic FROM publication_timeline_events WHERE proposal_id=? ORDER BY seq DESC LIMIT 1').bind(focus).first():null,
  db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('publication_review_receipts','creative_publications','publication_action_receipts','instagram_feed_attempts')").all(),
 ]);
 const present=new Set((legacy.results||[]).map(r=>r.name));
 let heads=head.results||[];
 if(pin&&!heads.some(r=>r.topic===pin.topic)){
  const extra=await db.prepare('SELECT *, (SELECT COUNT(*) FROM publication_timeline_events WHERE topic=?) AS event_count FROM publication_timeline_events WHERE topic=? ORDER BY seq DESC LIMIT 1').bind(pin.topic,pin.topic).first();
  if(extra)heads=[extra,...heads];
 }
 const summaries=heads.map(row=>({id:row.proposal_id,topic:row.topic,title:row.title,kind:row.kind,status:row.status,
  at:row.event==='observed'?row.version_at:row.observed_at,eventCount:row.event_count}));
 const subject=pin?.topic||heads[0]?.topic;
 if(!subject)return {items:summaries,events:[],selected:''};
 const [events,sent,actions]=await Promise.all([
  db.prepare('SELECT * FROM publication_timeline_events WHERE topic=? ORDER BY seq DESC LIMIT 100').bind(subject).all(),
  db.prepare(`SELECT proposal_id,seat,recorded_at,caption,affiliate_url,channel FROM publication_timeline_sent
   WHERE proposal_id IN (SELECT proposal_id FROM publication_timeline_events WHERE topic=?)
   ${present.has('publication_review_receipts')?`UNION ALL SELECT r.proposal_id,r.fingerprint,r.recorded_at,NULL,NULL,NULL
   FROM publication_review_receipts r WHERE r.proposal_id IN (SELECT proposal_id FROM publication_timeline_events WHERE topic=?)
   AND NOT EXISTS(SELECT 1 FROM publication_timeline_sent s WHERE s.proposal_id=r.proposal_id AND s.seat=r.fingerprint)`:''}
   ${present.has('creative_publications')?`UNION ALL SELECT r.creative_id,CAST(r.version AS TEXT),r.published_at,NULL,NULL,NULL
   FROM creative_publications r WHERE r.creative_id IN (SELECT proposal_id FROM publication_timeline_events WHERE topic=?)
   AND NOT EXISTS(SELECT 1 FROM publication_timeline_sent s WHERE s.proposal_id=r.creative_id AND s.seat=CAST(r.version AS TEXT))`:''}
   ORDER BY recorded_at DESC LIMIT 50`).bind(subject,...(present.has('publication_review_receipts')?[subject]:[]),...(present.has('creative_publications')?[subject]:[])).all(),
  present.has('publication_action_receipts')?db.prepare(`SELECT a.*${present.has('instagram_feed_attempts')?',i.state AS provider_state,i.media':''}
   FROM publication_action_receipts a ${present.has('instagram_feed_attempts')?"LEFT JOIN instagram_feed_attempts i ON a.action='instagram_attempt' AND i.campaign_id=a.campaign_id AND i.proposal_id=a.subject_id AND i.started_at=a.recorded_at":''}
   WHERE a.subject_id IN (SELECT proposal_id FROM publication_timeline_events WHERE topic=?) ORDER BY a.recorded_at DESC LIMIT 50`).bind(subject).all():{results:[]},
 ]);
 const selected=summaries.find(r=>r.topic===subject);
 const history=(events.results||[]);
 const eventsView=displayPublicationEvents(history,sent.results||[],actions.results||[]);
 return {items:summaries,selected:selected?.id||'',events:eventsView,truncated:history.length<(selected?.eventCount||0),focusFound:!focus||Boolean(pin)};
}
