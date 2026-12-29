# C3 — publicação humana explícita (Preview)

A migration local `infra/006-publication-human-preview.sql` é aditiva e
idempotente. Não aplicar em produção nem publicar este código a partir deste
artefato sem nova autorização. A tabela `human_publication_receipts` registra
a identidade exata e SHA-256 do material, ator pseudônimo de sessão e horário
de servidor. Nenhum recibo anterior é importado ou inventado.

- Uma proposta de rede revisada/aplicada, ou um criativo do Estúdio aprovado
  apenas pelo fluxo antigo, não autoriza novo envio, preparo ou exportação.
  A revisão explícita exata pode criar a autorização faltante. Mudança na
  proposta, legenda, versão ou criativo invalida o recibo; preço/link devem
  continuar válidos pelas regras comerciais existentes.
- A Sala exige grant opaco autenticado, vinculando sessão, request, D1 e rota,
  inclusive nas funções internas de registro e na publicação da vitrine.
  O envio manual repete somente o mesmo recibo, não gera envio.
- O Instagram direto (experimental) exige a mesma autorização, versão exata,
  recibo de proposta e confirmação da prévia. O helper interno também verifica
  sessão/rota antes de iniciar chamadas à Meta e antes de publicar. Facebook
  continua desativado. Testes usam somente provedores simulados.
- O Worker/cron não finaliza nenhuma fila antiga da vitrine no ambiente
  protegido. A ação manual de publicar agora confere todos os requisitos e
  inclui recibo específico de destino/campanha, inserção/ativação e registro
  live no mesmo lote D1; não cria fila futura. Caso falhe, retorna 409 ou 503
  sem afirmar publicação. A migration contém triggers que também impedem que
  código Worker antigo insira ou torne live um item sem o recibo exato.
- Estado histórico já live não é alterado pela migration; permanece disponível
  para exibição pública se ainda válido pelas regras comerciais. Não pode
  servir de nova autorização de rede sem recibo atual. Registros antigos
  pendentes continuam no histórico, não avançam automaticamente.
- Entrega local. Não houve push, deploy, migration remota, envio Meta ou
  alteração de produção. Para cobrir código antigo em outros fluxos, aplicar
  o conjunto completo de migrations C3 e validar Worker/Pages conjuntamente.
  C4 permanece responsável pelo outbox e recuperação de falhas posteriores.

Testes: 28/28 `command-center-c1-publication.test.mjs`,
`review-publication.test.mjs`, `instagram-one-click.test.mjs`,
`facebook-one-click.test.mjs`. Incluem sessão real via middleware em SQLite
local, reaprovação de estado legado, tentativa Worker sem recibo, trigger de
INSERT/UPDATE, recusa de ator forjado, prova/link alterados, limitação de
campanha, replay e timeout simulado. Três testes históricos de exportação do
Estúdio/Maya/Sala também passam explicitamente no contexto de produção legado
simulado, sem acesso à produção real.
