import { sidebar } from '../../lib/admin-shell.js';
import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';

const links = [
 ['/admin','01','Painel principal','Prioridades, tráfego e atalhos da operação'],
 ['/admin/revisoes?area=marketing#propostas','02','Fila de revisão','Abra as peças que precisam da sua decisão'],
 ['/admin/publicacao#decisoes-publicacao','03','Sala de Publicação','Confira versões, aprovações e links'],
 ['/admin/previews-redes?visao=no-ar','04','Redes no ar','Veja o conteúdo dos canais conectados'],
];
export function onRequestGet({request}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#121824"><meta name="apple-mobile-web-app-capable" content="yes">
<title>Aplicativo do painel | MECCARTPLACE</title>
<link rel="manifest" href="/assets/admin-app.webmanifest"><link rel="icon" href="/assets/admin-app-192.png">
<link rel="apple-touch-icon" href="/assets/admin-app-192.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/admin-app.css">
<script src="/assets/admin-theme.js"></script><script type="module" src="/assets/admin-app.js"></script>
</head><body>${sidebar('/admin/aplicativo',{appPreview:true})}<main id="admin-content" tabindex="-1">
<section class="app-hero" aria-labelledby="app-title">
 <div class="app-brand"><img src="/assets/admin-app-192.png" alt="" width="60" height="60"><span>MECCARTPLACE ADMIN</span></div>
 <p class="app-zone">PREVIEW · AMBIENTE DE TESTES</p>
 <h1 id="app-title">Seu painel, no seu dispositivo.</h1>
 <p class="app-intro">Entre com seu login de sempre. Acesse a operação, revise as peças da Maya e acompanhe as redes no mesmo app.</p>
 <div class="app-actions">
  <a href="/admin" class="app-primary">Abrir painel</a>
  <button type="button" id="app-install" class="app-install" hidden>Instalar aplicativo</button>
  <a href="#app-instrucoes" id="app-help" class="app-install">Como instalar</a>
 </div>
 <p id="app-status" class="app-status" role="status">O painel precisa de internet. Dados privados não ficam disponíveis offline.</p>
</section>
<section class="app-shortcuts" aria-labelledby="app-shortcuts">
 <h2 id="app-shortcuts">Acesso rápido</h2>
 <div class="app-grid">${links.map(([link,number,title,label])=>`<a class="app-card" href="${link}"><span aria-hidden="true">${number}</span><div><strong>${title}</strong><small>${label}</small></div><b aria-hidden="true">↗</b></a>`).join('')}</div>
</section>
<section id="app-instrucoes" class="app-guide" aria-labelledby="app-help-title">
 <h2 id="app-help-title">Instale no seu dispositivo</h2>
 <p><strong>Windows ou Android:</strong> abra esta página no Chrome ou Edge. Use “Instalar aplicativo” quando aparecer ou o menu do navegador, em “Instalar” ou “Adicionar à tela inicial”.</p>
 <p><strong>iPhone:</strong> abra no Safari, toque em Compartilhar, escolha “Adicionar à Tela de Início” e use “Abrir como App da Web” se aparecer.</p>
 <p>Quando a sessão expirar, o app pede seu login novamente. A instalação não altera suas permissões.</p>
</section>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
}
