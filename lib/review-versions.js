import { claimReview, ensureReviewDedupe, releaseReview, reviewHandle, reviewDecisionSnapshot, reviewDecisionVersion, decisionSnapshotWhere, decisionSnapshotArgs } from './review-dedupe.js';

export const reviewViews=new Set(['pending','history','changes']);
export const reviewedSQL="'reviewed','sent','applied','unchanged','rejected','vetoed'";
export const archivedStates=['reviewed','sent','applied','unchanged','rejected','vetoed','archived'];
export const historySQL=archivedStates.map(x=>"'"+x+"'").join(',');
export const allowedPendingStatuses="('awaiting_review','approved')";
export const newerRelation=(original,next,oldKey,newKey)=>`
 ${newKey}.family_key=${oldKey}.family_key AND ${newKey}.exact_key<>${oldKey}.exact_key
 AND (${next}.created_at>${original}.created_at OR (${next}.created_at=${original}.created_at AND ${next}.id>${original}.id))
 AND ${next}.status IN ${allowedPendingStatuses}`;
export async function ensureReviewArchive(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS review_version_archive(
  proposal_id TEXT PRIMARY KEY,replacement_id TEXT NOT NULL,reason TEXT NOT NULL,archived_at INTEGER NOT NULL,
  previous_status TEXT NOT NULL,archived_by TEXT NOT NULL DEFAULT 'admin'
 )`).run();
}
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const labels={
 amount:'Preço',price:'Preço',priceLabel:'Preço exibido',payment:'Pagamento',priceSource:'Fonte de preço',
 source:'Fonte',link:'Link da oferta',sourceLink:'Fonte da oferta',referenceUrl:'Fonte da oferta',image:'Imagem',
 images:'Imagens',imageUrl:'Imagem',imagePath:'Imagem',imageUrls:'Galeria',target:'Destino',destination:'Destino',
 caption:'Legenda',name:'Nome',description:'Descrição',reply:'Resposta',title:'Título',
 story:'Story',reel:'Reel',headline:'Título do criativo',cta:'Chamada',scenes:'Cenas',
 day:'Data da campanha',date:'Data',campaignId:'Campanha',channel:'Canal',format:'Formato',seoTitle:'Título SEO',seoDescription:'Descrição SEO',
};
const truncate=(v,n=180)=>v.length>n?v.slice(0,n-1)+'…':v;
function printable(value,key){
 if(value===null||value===undefined||value==='')return 'Não informado';
 if(key==='amount'&&Number.isSafeInteger(value))return money.format(value/100);
 if(typeof value==='string')return truncate(value);
 if(typeof value==='number'||typeof value==='boolean')return String(value);
 if(Array.isArray(value)) {
  if(value.every(v=>typeof v==='string'))return truncate(value.join(' · '));
  return value.length+' item(ns); confira o material abaixo';
 }
 return 'Dados estruturados; confira o material abaixo';
}

export function versionDeltas(previous,current){
 const output=[];
 if(previous.title!==current.title)output.push({label:'Título',before:printable(previous.title,'title'),after:printable(current.title,'title')});
 function visit(a,b,depth=0){
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b)||depth>3)return;
  for(const k of Object.keys({...a,...b})){
   if(output.length>=10)break;
   const x=a[k],y=b[k],label=Object.hasOwn(labels,k)?labels[k]:null;
   if(label&&JSON.stringify(x)!==JSON.stringify(y)){
    const before=printable(x,k),after=printable(y,k);
    if(before!==after)output.push({label,before,after});
   }
   if(!label||k==='story'||k==='reel')visit(x,y,depth+1);
  }
 }
 visit(previous.payload,current.payload);
 return output;
}

export async function archiveOlderReview(db,{id,replacementId,reason,reviewFingerprint,replacementFingerprint,reviewDecisionVersion:version,replacementDecisionVersion},{actor='admin'}={}){
 const clean=typeof reason==='string'?reason.trim().replace(/\s+/g,' '):'';
 if(typeof id!=='string'||!id||id.length>128||typeof replacementId!=='string'||!replacementId||replacementId.length>128
    ||id===replacementId||clean.length<5||clean.length>240||!/^[a-f0-9]{64}$/.test(reviewFingerprint||'')
    ||!/^[a-f0-9]{64}$/.test(replacementFingerprint||''))return {status:400,error:'Informe um motivo de 5 a 240 caracteres e escolha a versão substituta.'};
 await Promise.all([ensureReviewArchive(db),ensureReviewDedupe(db)]);
 const strict=actor!=='admin';
 const originalSnapshot=strict?await reviewDecisionSnapshot(db,id):null;
 const replacementSnapshot=strict?await reviewDecisionSnapshot(db,replacementId):null;
 if(strict&&(!originalSnapshot||!replacementSnapshot||await reviewDecisionVersion(originalSnapshot)!==version||
  await reviewDecisionVersion(replacementSnapshot)!==replacementDecisionVersion))
  return {status:409,error:'O estado de uma das versões mudou. Atualize a fila.'};
 const current=await db.prepare(`SELECT original.status,k.exact_key AS old_key,n.exact_key AS new_key FROM ai_proposals original
  JOIN review_exact_index k ON k.proposal_id=original.id JOIN ai_proposals next ON next.id=?
  JOIN review_exact_index n ON n.proposal_id=next.id
  WHERE original.id=? AND original.status IN ${allowedPendingStatuses} AND ${newerRelation('original','next','k','n')}`).bind(replacementId,id).first();
 if(!current||await reviewHandle(current.old_key)!==reviewFingerprint||await reviewHandle(current.new_key)!==replacementFingerprint)
  return {status:409,error:'Uma das versões mudou ou não está mais pendente. Atualize a fila.'};
 const attempt=await claimReview(db,id,current.old_key);
 if(!attempt)return {status:409,error:'Outra decisão já está em andamento ou foi registrada. Atualize a fila.'};
 let done=false;
 try{
  const now=Date.now();
  const [archived]=await db.batch([
   db.prepare(`UPDATE ai_proposals AS original SET status='archived'
    WHERE original.id=? AND original.status=?${strict?decisionSnapshotWhere('original'):''} AND EXISTS(
     SELECT 1 FROM review_exact_index k JOIN ai_proposals next ON next.id=?
     JOIN review_exact_index n ON n.proposal_id=next.id
     WHERE k.proposal_id=original.id AND k.exact_key=? AND n.exact_key=? AND ${newerRelation('original','next','k','n')}
     ${strict?'AND next.status=?'+decisionSnapshotWhere('next'):''}
     AND NOT EXISTS(SELECT 1 FROM review_exact_decisions d WHERE d.exact_key=n.exact_key AND d.state IN ('running','done'))
     AND NOT EXISTS(SELECT 1 FROM review_exact_index twin JOIN ai_proposals decided ON decided.id=twin.proposal_id
       WHERE twin.exact_key=n.exact_key AND decided.status IN ('reviewed','sent'))
    ) AND EXISTS(SELECT 1 FROM review_exact_decisions d WHERE d.exact_key=? AND d.attempt=? AND d.state='running')`)
    .bind(id,current.status,...(strict?decisionSnapshotArgs(originalSnapshot):[]),replacementId,current.old_key,current.new_key,...(strict?[replacementSnapshot.status,...decisionSnapshotArgs(replacementSnapshot)]:[]),current.old_key,attempt),
   db.prepare(`INSERT INTO review_version_archive(proposal_id,replacement_id,reason,archived_at,previous_status,archived_by)
    SELECT ?,?,?,?,?,? WHERE changes()=1`).bind(id,replacementId,clean,now,current.status,actor),
  ]);
  done=Boolean(archived.meta.changes);
  return done?{status:200,ok:true,id,replacementId}:{status:409,error:'A fila mudou antes do arquivamento. Nenhuma versão foi arquivada.'};
 }finally{await releaseReview(db,current.old_key,attempt,done).catch(()=>{});}
}
