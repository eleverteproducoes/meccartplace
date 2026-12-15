import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet} from '../functions/admin/previews-redes.js';
import {channels,selectedChannel,profileLink,instagramPost} from '../assets/social-browser-model.js';
import {SOCIAL_PROVIDERS} from '../lib/social-oauth.js';
const base='https://feature-control-theme.meccartplace.pages.dev';
test('Navegador social só existe no Preview e preserva o material exato',async()=>{
 const res=onRequestGet({request:new Request(base+'/admin/previews-redes?revisao=og-piloto')});
 assert.equal(res.status,200);
 assert.equal(res.headers.get('Cache-Control'),'no-store');
 const s=await res.text();
 assert.match(s,/publicacao\?revisao=og-piloto#decisoes-publicacao/);
 assert.doesNotMatch(s,/instagram-feed-preview\?revisao=og-piloto/);
 assert.doesNotMatch(s,/<iframe|id="social-browser"[^]*<form/);
 assert.equal(onRequestGet({request:new Request('https://meccartplace.pages.dev/admin/previews-redes')}).status,404);
 const bad=await onRequestGet({request:new Request(base+'/admin/previews-redes?revisao=%22%3Cscript%3E')}).text();
 assert.doesNotMatch(bad,/<script>/);
});
test('Todas as conexões têm formato; links são oficiais e não aceitam redirecionamentos arbitrários',()=>{
 assert.deepEqual(Object.keys(channels),SOCIAL_PROVIDERS.map(x=>x.id));
 assert.equal(selectedChannel('constructor'),'instagram');
 assert.equal(profileLink('facebook','https://www.facebook.com/profile.php?id=123&ref=elsewhere'),'https://www.facebook.com/profile.php?id=123');
 assert.equal(profileLink('tiktok','https://www.tiktok.com/@meccartplace?x=y'),'https://www.tiktok.com/@meccartplace');
 assert.equal(profileLink('whatsapp','https://whatsapp.com/channel/A123'),'https://whatsapp.com/channel/A123');
 assert.equal(profileLink('instagram','https://instagram.com.evil.test/meccartplace'),'');
 assert.equal(profileLink('instagram','https://elsewhere@instagram.com/meccartplace'),'');
 assert.equal(profileLink('youtube','https://youtube.com/watch?v=x'),'');
 assert.equal(instagramPost('https://instagram.com/p/XYZ/?test=1'),'https://instagram.com/p/XYZ/');
 assert.equal(instagramPost('https://instagram.com/l.php?x=1'),'');
});

test('Canal do YouTube usa apenas ID UC válido no player oficial',async()=>{
 const {uploadsPlayer}=await import('../functions/admin/redes-ao-vivo.js');
 assert.equal(uploadsPlayer('UC'+'x'.repeat(22)),'https://www.youtube-nocookie.com/embed/videoseries?list=UU'+'x'.repeat(22));
 assert.equal(uploadsPlayer('@meccartplace'),'');
});
