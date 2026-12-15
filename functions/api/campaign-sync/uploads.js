import { reservePackage } from '../../../lib/campaign-packages.js';
import { packageSync } from '../../../lib/campaign-package-http.js';
export const onRequestPost=context=>packageSync(context,reservePackage,{storage:true,post:true});
