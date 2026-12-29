import { humanPublicationRequired } from '../../lib/human-publication-policy.js';
import { productionWhatsappHandoff } from '../../lib/traffic-production-handoff.js';
import { whatsappRedirectUrl, validTrafficRedirectOrigin } from '../../lib/traffic-redirect.js';
import { ensureBrandSelection } from '../../lib/brand-selection.js';
import { LINK_GATE_ERROR, LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { publicationHandoff, recordManualPublication } from '../../lib/publication-handoff.js';
import { humanDecisionActorFor } from './_middleware.js';

const json = (data,status=200) => Response.json(data,{ status,headers:{'Cache-Control':'no-store'} });

export async function onRequestPost({ env,request,data }) {
  const origin = new URL(request.url).origin;
  if (request.headers.get('Origin') !== origin || request.headers.get('Content-Type') !== 'application/json')
    return json({error:'Origem ou formato inválido.'},403);
  const human=humanPublicationRequired(env,request);
  if(human&&!humanDecisionActorFor(data,request,env?.TRAFFIC_DB))
    return json({error:'Sessão administrativa obrigatória.'},403);
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 600) return json({error:'Solicitação inválida.'},400);
  let body;
  try { body = JSON.parse(raw); } catch { return json({error:'Solicitação inválida.'},400); }
  if (typeof body?.id !== 'string' || !/^cr-[a-z0-9-]{1,100}$/.test(body.id)
    || !Number.isSafeInteger(body.version) || body.version <= 0
    || !['prepare','prepare_whatsapp','record_published'].includes(body.action)) return json({error:'Selecione a versão aprovada.'},400);
  if(human&&body.action==='record_published'&&body.confirmed!==true)
    return json({error:'Confirme que esta versão exata já foi enviada manualmente.'},400);
  try {
    const {id,version,action} = body;
    if(action==='prepare_whatsapp'){
      if(!validTrafficRedirectOrigin(origin)||!/^admin-session:[a-f0-9]{64}$/.test(data?.publicationApprovalActor||''))return json({error:'Sessão administrativa obrigatória.'},403);
      const packet=await productionWhatsappHandoff(env.TRAFFIC_DB,id,version,origin);
      const whatsappUrl=packet?.affiliateVerified?await whatsappRedirectUrl(origin,'creative',id,version,{...packet,url:packet.shareUrl}):null;
      if(!whatsappUrl)return json({error:LINK_GATE_ERROR+' Confira também a cotação atual e a versão aprovada.'},409);
      return json({packet:{...packet,whatsappUrl}});
    }
    if(origin===LINK_GUARD_PREVIEW)await ensureBrandSelection(env.TRAFFIC_DB);
    const result = action === 'record_published'
      ? await recordManualPublication(env.TRAFFIC_DB,id,version,origin,{human,data,request})
      : await publicationHandoff(env.TRAFFIC_DB,id,version,origin);
    return result ? json(action === 'prepare' ? {packet:result} : {ok:true})
      : json({error:origin===LINK_GUARD_PREVIEW?LINK_GATE_ERROR+' Confira também a versão aprovada, as fotos e se as informações batem com a cotação oficial atual.':'Confira a aprovação atual, as fotos da biblioteca, a cotação e a campanha.'},409);
  } catch(e) {
    return json({error:e?.message==='PUBLICATION_ACTION_SCHEMA_REQUIRED'?'Migration 012 necessária para registrar o envio. Nenhum registro novo foi criado.':'Não foi possível preparar a publicação.'},503);
  }
}
