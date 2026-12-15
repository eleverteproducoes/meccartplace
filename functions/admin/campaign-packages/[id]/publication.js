import { confirmPackagePublication } from '../../../../lib/campaign-packages.js';
import { packageAdmin } from '../../../../lib/campaign-package-http.js';
import { brandSocialPosts } from '../../../../lib/instagram-inbox.js';
export const onRequestPost=context=>packageAdmin(context,(env,id,body)=>confirmPackagePublication(env,id,body,{brandPosts:brandSocialPosts}),{write:true});
