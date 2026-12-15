import { LINK_GUARD_PREVIEW } from './affiliate-link-guard.js';
import { automaticVitrine } from './automatic-publication.js';

export const feedArt='/assets/instagram-card-v1.jpg';
const disclosure='Publicidade | Podemos receber comissão pelo link de afiliado.';
export function buildFeedPreview(candidate){
 if(!candidate?.name||!candidate.caption||!candidate.url||!candidate.listing)return null;
 if(/(?:https?:\/\/|www\.)|(?:\blink\s+(?:do|no|nos)\s+story|arraste para cima)/iu.test(candidate.caption))return null;
 const caption=[/afiliad/iu.test(candidate.caption)?'':disclosure,candidate.caption.trim(),
  `No nosso perfil, toque no link da bio e procure por “${candidate.name}”.`].filter(Boolean).join('\n\n');
 if([...caption].length>2200)return null;
 return {
  target:'@meccartplace',
  title:candidate.name,
  caption,
  photo:feedArt,
  affiliate:candidate.url,
  listing:candidate.listing,
  bio:'/links',
 };
}

export async function instagramFeedPreview(db,{now=Date.now()}={}){
 const candidates=await automaticVitrine(db,{now,details:true});
 return candidates.flatMap(c=>{const item=buildFeedPreview(c);return item?[{...item,id:c.id,version:c.version}]:[];});
}

export function isFeedPreviewOrigin(url){
 return new URL(url).origin===LINK_GUARD_PREVIEW;
}
