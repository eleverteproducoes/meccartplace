import { listCreativePackageOffers } from '../../../lib/campaign-packages.js';
import { packageSync } from '../../../lib/campaign-package-http.js';

export const onRequestGet=context=>packageSync(context,env=>listCreativePackageOffers(env));
