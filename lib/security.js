import { initialSite } from './defaults.js';
import { validSite, hydrateSite } from './site.js';
export function cleanSite(site){
 const fields=Object.fromEntries(Object.keys(initialSite.fields).map(k=>[k,site.fields[k]]));
 const products=site.products.map(({id,name,category,description,image,images,link,visible})=>({id,name,category,description,image,...(Array.isArray(images)&&images.length?{images:images.slice(0,6)}:{}),link,visible}));
 return {revision:site.revision,fields,products};
}
export function backupOf(site){
 return {format:'meccartplace-site',version:1,createdAt:new Date().toISOString(),site:cleanSite(site)};
}
export function parseBackup(value,revision){
 if(value?.format!=='meccartplace-site'||value.version!==1||!value.site?.fields||!Array.isArray(value.site.products))return null;
 const site=hydrateSite(revision,value.site);
 return validSite(site)?cleanSite(site):null;
}
export async function ensureAudit(db){
 await db.prepare('CREATE TABLE IF NOT EXISTS publication_audit (revision INTEGER PRIMARY KEY, published_at INTEGER NOT NULL)').run();
 await db.prepare("CREATE TRIGGER IF NOT EXISTS site_publication_audit AFTER INSERT ON site_versions BEGIN INSERT INTO publication_audit(revision,published_at) VALUES(NEW.revision,CAST(strftime('%s','now') AS INTEGER)*1000); END").run();
}
