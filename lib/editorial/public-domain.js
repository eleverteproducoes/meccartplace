// Metadata-only identity. Never use this helper for OAuth, admin, /ir or collectors.
import { PUBLIC_DOMAIN_ORIGIN, OPERATIONAL_PRODUCTION_ORIGIN } from '../public-host.js';
export const publicOrigin=PUBLIC_DOMAIN_ORIGIN;
export function publicAssetUrl(value){
 const u=new URL(value,publicOrigin+'/');
 if(u.origin===OPERATIONAL_PRODUCTION_ORIGIN&&/^\/(?:assets\/|media\/)/.test(u.pathname))u.host=new URL(publicOrigin).host;
 return u.href;
}
