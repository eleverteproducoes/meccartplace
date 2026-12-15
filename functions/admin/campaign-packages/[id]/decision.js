import { decidePackage } from '../../../../lib/campaign-packages.js';
import { packageAdmin } from '../../../../lib/campaign-package-http.js';
export const onRequestPost=context=>packageAdmin(context,decidePackage,{write:true,storage:true});
