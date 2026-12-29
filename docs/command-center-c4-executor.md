# C4 — Executor de encaminhamentos internos do site (somente Preview)

O Worker chama `drainSiteReleaseOutbox` apenas se o ambiente declara a
origem canônica Preview e `REVIEW_DEDUP_PREVIEW=1`. O executor também
valida esse contexto; exige a migration 009 completa antes de trabalhar
e não inicializa as tabelas de agentes sem tarefas elegíveis.

- A migration associa tarefas ao recibo exato de aplicação e ao produto
  recém-visível. O backfill limitado (até cinco recibos C2 por rodada)
  só reconstrói tarefas a partir desse histórico verificável. Nunca
  infere aprovação de status de agentes.
- Até seis tarefas são reclamadas por rodada; cada uma possui lease
  de 60 segundos, token isolado, contador acumulado e limite de tentativas
  persistido (quatro por padrão). Falha deixa motivo fixo e retry após
  30 segundos, em progressão exponencial limitada a 15 minutos. Lease
  expirado pode ser recuperado; orçamento esgotado vira `failed`. Não
  há reset automático de tarefas terminais. Se a gravação da própria
  falha estiver indisponível, o lease permite recuperação quando o D1
  retornar. Não são expostos argumentos, stack ou conteúdo de erros.
- Antes de encaminhar, revalida o recibo publicado, revisão histórica
  exata e conteúdo/visibilidade do produto atual. A transação repete
  o CAS desses dados, inclusive revisão/conteúdo atual. Um produto
  ocultado, trocado ou sem referência inequívoca é `skipped`.
- `done` significa **pedido/mensagem interna registrada**, jamais
  que um criativo, guia, galeria ou publicação foi efetivamente executado.
  Para Maya, reutiliza o grupo padrão de pedido do produto se existir
  (não reabre material preparado nem duplica pedido), adiciona evidência
  do recibo e registra o ID correspondente. Para SEO e galeria, cria
  mensagens determinísticas dirigidas aos agentes; as mensagens podem
  deixar a janela de histórico do painel, mas o recibo de encaminhamento
  permanece no outbox. Não altera `site_versions`, `seo_guides`,
  campanhas, aprovações ou filas públicas. Não chama provedor externo,
  IA paga, rede social ou o helper legado que engole erros.
- A conclusão e o efeito interno são uma única transação D1. Uma
  asserção SQL final impede estado concluído sem o efeito correspondente,
  inclusive quando um trigger ignora silenciosamente um INSERT. A
  duplicação por retry é evitada por IDs determinísticos, grupo e
  constraints. Os endpoints de retry manual e a UI pertencem ao módulo
  de ledger; nenhuma falha é reportada como sucesso.

## Validação local

`node --test tests/command-center-c4-executor.test.mjs` — **6/6**.
SQLite, criação de rascunho/aprovação/aplicação pelos endpoints reais
com cookie de sessão HMAC, novos produtos fictícios e Worker
`scheduled` real com jobs gerais desabilitados na fixture. Cobriu:

1. Env não autorizado, limite por rodada e concorrência de executores;
2. RAISE(ABORT), rollback conjunto, retry com backoff e saída única;
3. Mudança de site entre validação e escrita, produto ocultado;
4. Backfill de recibo C2, lease expirado e orçamento esgotado pelo Worker;
5. RAISE(IGNORE), ausência de falso sucesso e deduplicação de pedido
   previamente preparado;
6. Migration parcialmente aplicada, nenhuma tarefa ou inicialização
   de agente executada.

Todos os casos bloquearam chamadas de rede na fixture. Nenhuma
migration remota, push, deploy, configuração ou Worker de Produção foi
modificado. O teste local não confirma a execução futura no D1 remoto.
