# C2 — solicitação de aplicação de conteúdo (Preview)

Somente o ambiente canônico Preview expõe `/admin/site-release`. Não aplicar
a migration em produção. A migration aditiva `infra/005-site-release-preview.sql`
é explícita e repetível; sem ela os caminhos C2 devem falhar fechados antes de
registrar uma solicitação. Não há criação implícita da tabela de recibos.

- Editor: salvar cria um `draft`, não `site_versions`. A aprovação explícita
  transforma o rascunho em `approved`; publicação exige outra confirmação.
- Proposta de catálogo/SEO ou guia: a aprovação individual existente cria uma
  solicitação `approved` com o conteúdo calculado pelo servidor. A proposta
  vira `reviewed`, e a vitrine/guia permanecem inalterados até a aplicação.
- Aplicar/discardar exige uma sessão humana validada e a identidade SHA-256
  imutável da solicitação, retornando 409 após uso ou alteração. O servidor
  confere o conteúdo integral, base persistida, revisão, mídia, referência
  da proposta e estado atual de guia/slug; guia usa somente HTML gerado com
  elementos simples e âncoras internas dos produtos conferidos. O lote D1
  atualiza site/guia, proposta e recibo juntos, com rollback em erro.
- Ator da criação, aprovação e decisão é um identificador pseudônimo oriundo
  da sessão validada, com horário de servidor. GET limita a lista a 30 sem
  snapshots completos; detalhe preciso é consultado por ID. Nenhum conteúdo
  de propostas cru ou token é exposto; apenas prefixos dos atores dos recibos.
- Limite de 30 solicitações abertas, conteúdo ≤400 KB; histórico não é apagado
  automaticamente. Descartar conserva a solicitação e marca a proposta exata
  como arquivada caso ainda permaneça na versão revisada.
- Um novo produto visível grava no recibo e retorna `postPublish: pending_c4` porque o antigo
  `enqueuePostPublishTasks` engolia falhas de tarefas. Não há tentativa de
  enfileirar nem confirmação fictícia neste C2. Outbox/recuperação idempotente
  pertence a C4; somente alterações do site/guia e seus recibos foram feitos.
- Não inclui deployment, aciona publicação externa, modifica Worker nem aplica
  SQL remotamente. Os caminhos legados autônomos são responsabilidade de C3.

Testes em SQLite em memória por middleware real, com cookie gerado pela rota
de login: `node --test tests/command-center-c2-release.test.mjs` (4/4), cobrindo
schema ausente, migration repetida, sessão Basic apenas leitura, decisão
de versão errada/duplicada, dois rascunhos concorrentes, recibos e auditoria,
falha transacional, mídia excluída, mudança do conteúdo de base e limite de
requisição. Os testes P3 exercitam também propostas e guia.
