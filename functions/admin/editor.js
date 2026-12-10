export function onRequestGet() {
  return new Response(`<!doctype html>
<html lang="pt-BR" data-bs-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Editar vitrine | MECCARTPLACE</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<script src="/assets/editor.js" defer></script>
</head>
<body class="layout-fluid">
<aside class="sidebar navbar navbar-dark">
  <a class="brand navbar-brand" href="/admin"><img src="/assets/logo.svg" alt="MECCARTPLACE"></a>
  <nav aria-label="Administração"><small>ANÁLISES</small><a href="/admin">Visão geral</a><a href="/admin#trafego">Tráfego</a><a href="/admin#produtos">Desempenho</a><small>GESTÃO DA LOJA</small><a href="/admin/editor#catalogo">Produtos e afiliados</a><a href="/admin/editor#conteudo">Editar vitrine</a><a href="/admin/ofertas">Monitor de ofertas</a><a href="/admin/automacoes">Automações</a></nav>
  <a class="store" href="/" target="_blank" rel="noopener">Abrir a vitrine ↗</a>
</aside>
<main>
  <h1>Editar vitrine</h1>
  <form id="editor">
    <div class="publish">
      <p id="message" role="status">Carregando conteúdo…</p>
      <button class="btn btn-outline-secondary" id="restore" type="button" hidden>Carregar versão anterior</button>
      <button class="btn btn-primary primary" id="publish" disabled>Publicar alterações</button>
    </div>
    <div id="workspace" hidden>
      <section class="card panel" id="catalogo">
        <div class="panel-header"><h2>Catálogo</h2><button class="btn btn-outline-secondary" type="button" id="add">+ Novo produto</button></div>
        <p class="hint">A ordem da lista define a posição na vitrine. Produtos ocultos continuam disponíveis para edição.</p>
        <div class="catalog-tools"><input id="product-search" class="form-control" type="search" placeholder="Buscar produto ou categoria" aria-label="Buscar produto ou categoria"><select id="product-filter" class="form-select" aria-label="Visibilidade"><option value="all">Todos</option><option value="visible">Visíveis</option><option value="hidden">Ocultos</option></select><p id="catalog-count" role="status"></p></div><div id="items"></div>
      </section>
      <section class="card panel" id="conteudo"><h2>Página inicial</h2><div class="fields" id="fields"></div></section>
    </div>
  </form>
</main>
</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
