import { finalizePackage } from '../../../lib/campaign-packages.js';
import { packageSync } from '../../../lib/campaign-package-http.js';
export const onRequestPost=context=>packageSync(context,(env,body,d)=>finalizePackage(env,body.id,d),{storage:true,post:true});
