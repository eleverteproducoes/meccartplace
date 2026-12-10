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
  <nav aria-label="Administração">
    <a href="/admin">Visão geral</a>
    <a href="#catalogo">Gerenciar produtos</a>
    <a href="#conteudo">Editar página inicial</a>
  </nav>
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
        <div class="card panel-header"><h2>Catálogo</h2><button class="btn btn-outline-secondary" type="button" id="add">+ Novo produto</button></div>
        <p class="hint">A ordem da lista define a posição na vitrine. Produtos ocultos continuam disponíveis para edição.</p>
        <div id="items"></div>
      </section>
      <section class="card panel" id="conteudo"><h2>Página inicial</h2><div class="fields" id="fields"></div></section>
    </div>
  </form>
</main>
</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
