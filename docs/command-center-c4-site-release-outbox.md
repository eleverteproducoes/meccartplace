# C4 — outbox de tarefas pós-publicação (Preview)

Aplique **somente** em Preview e **somente após autorização** a migration aditiva
`infra/009-site-release-outbox-preview.sql`, após a 005. A instalação é explícita;
o GET não cria tabelas e um produto novo visível não pode ser publicado sem
schema completo. Não há backfill inferido de dados públicos ou aprovações antigas.

- O recibo de aplicação C2 e a revisão pública `site_versions` continuam no
  mesmo lote D1. Um trigger AFTER INSERT cria também o outbox, para **todos**
  os produtos que se tornaram visíveis: pedido de criativo, revisão SEO e
  pesquisa de galeria quando há no máximo uma imagem de galeria configurada.
  O limite anterior de cinco produtos foi removido desse fluxo. Qualquer
  falha de inserção do outbox impede a publicação e preserva a aprovação.
- Identidade de tarefa determinística `release_id:product_id:kind`, com
  unicidade também por essa tupla, snapshot imutável de produto e identidade
  SHA-256 do recibo de publicação. A tabela mantém estados
  `pending/running/retry/done/skipped/failed`, tentativas, limite, hora da
  próxima tentativa, lease, motivo e ID de resultado. Não há exclusão de
  histórico nem alteração de tarefas concluídas/ignoradas.
- O backfill explícito do executor verifica novamente SHA-256 do recibo
  C2, atores/horários, conteúdo integral da revisão histórica e base
  persistida, e cria apenas tarefas faltantes para `pending_c4` sem tarefas
  (o insert por release é atômico). A base zero usa a lista de produtos
  visíveis padrão do período C2, congelada na migration. Se recibos históricos
  forem inválidos, não há importação; aparecem como `pending_c4` sem tarefas
  e precisam de investigação. Um checkpoint com nova checagem em uma hora evita que recibos inválidos travem a revisão dos demais; não cria aprovação. Cada execução limita a quantidade de recibos
  legados examinados (30 padrão), não a quantidade de produtos de um recibo.
- Antes de executar/repetir, confere que o produto atual continua visível e
  exatamente igual ao snapshot publicado; mudança posterior invalida a tarefa.
  A execução não publica em rede, não modifica oferta, vitrine ou guia.
- Retry manual apenas para `retry`/`failed`, via sessão humana, versão de
  release e tentativa/updated_at exatas. Não reinicia contagem; quando
  esgotado, concede 3 tentativas adicionais sob confirmação explícita,
  registrando ator/hora e orçamento anterior/novo em evento append-only.
- O GET da Sala expõe contagens por estado e, no detalhe, tarefas individuais.
  `post_publish_state=pending_c4` preserva o fato de que a aplicação exigia
  tarefas; o outbox é o estado atual. Banco indisponível, migration ausente
  ou ausência de tarefas em recibo legado não significam concluído. A criação
  do outbox tampouco significa que uma tarefa foi executada ou enviada.

Teste local:
`node --test tests/command-center-c2-release.test.mjs` (6/6), com SQLite
real e middleware assinado: cinco testes de publicação/backfill/rollback
e um retry exato, incluindo sete produtos (20 tarefas), migration repetida,
rollback de falha injetada em outbox, replay, prova histórica, alteração
posterior de produto, recibo e auditoria imutáveis. Nenhuma chamada externa,
push, deploy ou migration remota.
