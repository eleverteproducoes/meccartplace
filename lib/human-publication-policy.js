/** An unclassified execution context cannot authorize a public mutation. */
export const PRODUCTION_ORIGIN='https://meccartplace.pages.dev';
export const PREVIEW_ORIGIN='https://feature-control-theme.meccartplace.pages.dev';
export function humanPublicationRequired(env={},request){
  const config=env?.MELI_OAUTH_ORIGIN;
  // Explicit preview feature flags take precedence over an origin configured incorrectly.
  if(Object.entries(env||{}).some(([k,v])=>k.endsWith('_PREVIEW')&&String(v)==='1'))return true;
  if(config && config!==PRODUCTION_ORIGIN)return true;
  if(request){
    try{return new URL(typeof request==='string'?request:request.url).origin!==PRODUCTION_ORIGIN;}
    catch{return true;}
  }
  return config!==PRODUCTION_ORIGIN;
}
