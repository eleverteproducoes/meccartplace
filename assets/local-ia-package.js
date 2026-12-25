export const FORMAT='meccartplace.local-draft.v1';
export const MAX_BYTES=65536;
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const str=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s);
const hex=(s,n)=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/.test(s);
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?(?:Z|[+-]\d{2}:\d{2})$/.test(s)&&Number.isFinite(Date.parse(s))&&Date.parse(s)<=Date.now()+60000;
const enc=new TextEncoder();
export async function sha256(s){
 const bytes=await crypto.subtle.digest('SHA-256',enc.encode(s));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function parseLocalDraft(text){
 const fail=()=>{throw new Error('Pacote inválido, incompatível ou alterado. Exporte novamente na Central de Operações IA.');};
 if(typeof text!=='string'||enc.encode(text).length>MAX_BYTES)fail();
 let outer,p;try{outer=JSON.parse(text);if(!exact(outer,['format','payload','sha256'])||outer.format!==FORMAT||typeof outer.payload!=='string'||!hex(outer.sha256,64)||await sha256(outer.payload)!==outer.sha256)fail();p=JSON.parse(outer.payload);}catch{fail();}
 if(!exact(p,['id','kind','scope','theme','objective','draft','reviewDigest','reviewedAt','quality','permissions'])||
 !hex(p.id,32)||p.kind!=='conteudo'||p.scope!=='rascunho_textual_local'||
 !str(p.theme,150)||!str(p.objective,300)||!str(p.draft,12000)||!hex(p.reviewDigest,64)||!date(p.reviewedAt)||
 !exact(p.quality,['alerts','blockers','humanChecklist','semanticVerification'])||
 !Number.isSafeInteger(p.quality.alerts)||p.quality.alerts<0||p.quality.alerts>1000||p.quality.blockers!==0||
 p.quality.humanChecklist!==true||p.quality.semanticVerification!==false||
 !exact(p.permissions,['publish','buy','external','liveOffer'])||
 Object.values(p.permissions).some(v=>v!==false))fail();
 return Object.freeze({...p,checksum:outer.sha256,quality:Object.freeze(p.quality),permissions:Object.freeze(p.permissions)});
}
export function addLocalDraft(items,draft){
 const old=items.find(x=>x.id===draft.id);
 if(old){if(old.checksum===draft.checksum)return false;throw new Error('Já existe uma versão deste ID nesta sessão. Limpe a visualização antes de importar outra.');}
 if(items.length>=20)throw new Error('Limite de 20 rascunhos por sessão. Limpe a visualização para continuar.');
 items.unshift(draft);return true;
}
