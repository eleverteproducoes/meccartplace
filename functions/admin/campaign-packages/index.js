import { listCampaignPackages } from '../../../lib/campaign-packages.js';
import { packageAdmin } from '../../../lib/campaign-package-http.js';
export const onRequestGet=context=>packageAdmin(context,env=>listCampaignPackages(env));
