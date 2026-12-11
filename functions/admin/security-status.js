import { onRequestGet as health } from './health.js';
import { readSite, validSite } from '../../lib/site.js';
import { mediaExists } from '../../lib/media.js';
export async function onRequestGet(context){
 const {env}=context,db=env.TRAFFIC_DB;
 const data=await (await health(context)).json();
 let revision=null,products=null,valid=false,media=null,history=[],auditAvailable=false;
 if(db){
  try{const site=await readSite(db);revision=site.revision;products=site.products.length;valid=validSite(site);if(valid)media=await mediaExists(db,site)}catch{}
  try{await db.prepare('SELECT revision FROM publication_audit LIMIT 1').first();auditAvailable=true}catch{}
  try{
   const query=auditAvailable?'SELECT s.revision,a.published_at FROM site_versions s LEFT JOIN publication_audit a ON s.revision=a.revision ORDER BY s.revision DESC LIMIT 30':'SELECT revision,NULL AS published_at FROM site_versions ORDER BY revision DESC LIMIT 30';
   history=(await db.prepare(query).all()).results;
  }catch{}
 }
 return Response.json({checks:data.checks,automation:data.automation,oauth:data.oauth,revision,products,valid,media,history,auditAvailable,checkedAt:data.checkedAt,environment:env.CF_PAGES_BRANCH==='main'?'Produção (ramificação main)':env.CF_PAGES_BRANCH?'Prévia ('+env.CF_PAGES_BRANCH+')':'Ambiente não identificado'},{headers:{'Cache-Control':'no-store'}});
}
