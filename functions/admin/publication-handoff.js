import { whatsappRedirectUrl } from '../../lib/traffic-redirect.js';
import { ensureBrandSelection } from '../../lib/brand-selection.js';
import { LINK_GATE_ERROR, LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { publicationHandoff, recordManualPublication } from '../../lib/publication-handoff.js';

const json = (data,status=200) => Response.json(data,{ status,headers:{'Cache-Control':'no-store'} });

export async function onRequestPost({ env,request }) {
  const origin = new URL(request.url).origin;
  if (request.headers.get('Origin') !== origin || request.headers.get('Content-Type') !== 'application/json')
    return json({error:'Origem ou formato inválido.'},403);
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 600) return json({error:'Solicitação inválida.'},400);
  let body;
  try { body = JSON.parse(raw); } catch { return json({error:'Solicitação inválida.'},400); }
  if (typeof body?.id !== 'string' || !/^cr-[a-z0-9-]{1,100}$/.test(body.id)
    || !Number.isSafeInteger(body.version) || body.version <= 0
    || !['prepare','record_published'].includes(body.action)) return json({error:'Selecione a versão aprovada.'},400);
  try {
    const {id,version,action} = body;
    if(origin===LINK_GUARD_PREVIEW)await ensureBrandSelection(env.TRAFFIC_DB);
    const result = action === 'record_published'
      ? await recordManualPublication(env.TRAFFIC_DB,id,version,origin)
      : await publicationHandoff(env.TRAFFIC_DB,id,version,origin,{includeTraffic:origin===LINK_GUARD_PREVIEW});
    if(action==='prepare'&&result?.affiliateVerified){
      result.whatsappUrl=await whatsappRedirectUrl(origin,'creative',id,version,{...result,url:result.shareUrl});
    }
    return result ? json(action === 'prepare' ? {packet:result} : {ok:true})
      : json({error:origin===LINK_GUARD_PREVIEW?LINK_GATE_ERROR+' Confira também a versão aprovada, as fotos e se as informações batem com a cotação oficial atual.':'Confira a aprovação atual, as fotos da biblioteca, a cotação e a campanha.'},409);
  } catch {
    return json({error:'Não foi possível preparar a publicação.'},503);
  }
}
