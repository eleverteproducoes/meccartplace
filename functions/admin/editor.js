import { sidebar } from '../../lib/admin-shell.js';
export function onRequestGet() {
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>Studio | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg">
 <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
 <link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/studio.css">
 <script src="/assets/admin-theme.js"></script><script src="/assets/editor.js" defer></script>
 </head><body>${sidebar('/admin/editor#catalogo')}<main>
 <header class="page-header"><div><h1>Studio</h1><p>Gerencie a vitrine sem editar código.</p></div><a class="btn btn-outline-secondary" href="/" target="_blank" rel="noopener">Ver site publicado ↗</a></header>
 <form id="editor" novalidate>
 <div class="publish"><p id="message" role="status">Carregando…</p><button class="btn btn-outline-secondary" id="discard" type="button" disabled>Descartar rascunho</button><button class="btn btn-primary primary" id="publish" disabled>Publicar alterações</button></div>
 <div id="workspace" hidden>
 <nav class="studio-tabs" aria-label="Áreas do Studio"><a href="#catalogo">Produtos</a><a href="#conteudo">Página inicial</a><a href="#aparencia">Aparência</a><a href="#seo">SEO e contato</a><a href="#versoes">Versões</a></nav>
 <section class="card panel studio-page" id="catalogo"><div class="panel-header"><div><h2>Produtos</h2><p>Organize a seleção que aparece na vitrine.</p></div><button class="btn btn-primary" type="button" id="add">+ Novo produto</button></div>
 <div class="catalog-tools"><input id="product-search" class="form-control" type="search" placeholder="Buscar produto ou categoria" aria-label="Buscar produto ou categoria"><select id="product-filter" class="form-select" aria-label="Visibilidade"><option value="all">Todos os status</option><option value="visible">Visíveis</option><option value="hidden">Ocultos</option></select><p id="catalog-count" role="status"></p></div>
 <div class="studio-bulk"><button type="button" id="select-visible" class="btn btn-outline-secondary">Selecionar resultados</button><button type="button" id="bulk-show" class="btn btn-outline-secondary" disabled>Exibir selecionados</button><button type="button" id="bulk-hide" class="btn btn-outline-secondary" disabled>Ocultar selecionados</button></div>
 <div class="studio-products" id="items"></div><div class="studio-product-form" id="product-detail" hidden></div></section>
 <section class="card panel studio-page" id="conteudo" hidden><h2>Página inicial</h2><p class="hint">Edite o conteúdo por seção. A prévia ao lado acompanha o rascunho.</p><div class="studio-split"><div id="content-fields"></div><div id="content-preview" class="studio-preview" aria-label="Prévia ilustrativa"></div></div></section>
 <section class="card panel studio-page" id="aparencia" hidden><h2>Aparência e seções</h2><p class="hint">Escolha um estilo pronto e habilite as seções que deseja mostrar.</p><div class="studio-split"><div id="appearance-fields"></div><div id="appearance-preview" class="studio-preview"></div></div></section>
 <section class="card panel studio-page" id="seo" hidden><h2>SEO e contato</h2><p class="hint">Controle o texto que identifica sua página nas buscas. Os buscadores podem exibir textos diferentes.</p><div class="fields" id="seo-fields"></div><div id="seo-preview" class="studio-search-preview"></div></section>
 <section class="card panel studio-page" id="versoes" hidden><h2>Histórico de publicações</h2><p class="hint">Carregue uma versão anterior como rascunho e revise antes de publicar.</p><div class="actions"><select id="versions" class="form-select" aria-label="Versão anterior"></select><button id="restore" type="button" class="btn btn-outline-secondary">Carregar versão</button></div><p id="version-status" role="status"></p></section>
 </div></form><dialog id="studio-dialog"><h2 id="dialog-title"></h2><p id="dialog-text"></p><div class="actions"><button type="button" id="dialog-cancel" class="btn btn-outline-secondary">Cancelar</button><button type="button" id="dialog-confirm" class="btn btn-primary">Confirmar</button></div></dialog>
 </main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
