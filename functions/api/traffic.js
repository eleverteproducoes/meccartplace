import { recordCampaign } from '../../lib/marketing.js';
import { readSite } from '../../lib/site.js';
export async function onRequestPost({ request, env }) {
  if (!env.TRAFFIC_DB) return new Response(null, { status: 204 });
  const url = new URL(request.url);
  const length = Number(request.headers.get('Content-Length'));
  if (request.headers.get('Origin') !== url.origin
    || request.headers.get('Sec-Fetch-Site') !== 'same-origin'
    || !Number.isInteger(length) || length < 1 || length > 80) {
    return new Response(null, { status: 400 });
  }
  const raw = await request.text();
  const [event,campaign,...extra]=raw.split('|');
  const isCampaign = /^c-[a-f0-9]{24}$/.test(campaign || '');
  // Source-only referrals count toward traffic without claiming a campaign.
  const isSource = /^utm_[a-z0-9_-]{1,24}$/.test(campaign || '');
  if (extra.length || !event || (campaign !== undefined && !isCampaign && !isSource)) {
    return new Response(null, { status: 400 });
  }
  if (url.origin==='https://feature-control-theme.meccartplace.pages.dev'&&['utm_qa','utm_teste','utm_smoke'].includes(campaign))
    return new Response(null,{status:204});
  if (event !== 'view') {
    const site = await readSite(env.TRAFFIC_DB);
    if (!site.products.some(item => item.id === event && item.visible)) return new Response(null, { status: 400 });
  }

  const minute = Math.floor(Date.now() / 60000);
  try {
    await env.TRAFFIC_DB.prepare(
      'INSERT INTO traffic (minute, event, total) VALUES (?, ?, 1) ' +
      'ON CONFLICT(minute, event) DO UPDATE SET total = total + 1'
    ).bind(minute, event).run();
  } catch {
    return new Response(null, { status: 503 });
  }
  if(isCampaign){try{await recordCampaign(env.TRAFFIC_DB,campaign,event)}catch{ /* Preserve baseline traffic when campaign storage is unavailable. */ }}
  return new Response(null, { status: 204 });
}
