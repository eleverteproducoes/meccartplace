# C3 — Revisão humana de material e agentes (Preview)

- Em Preview ou contexto desconhecido, `generateSeoGuide(...,{stage:false})`
  gera apenas uma proposta pendente. `/admin/team-data` continua útil para
  pesquisa, rascunhos, execução de agentes e guias. O CEO registra pareceres
  do Conselho, não aprova/publica sozinho. O piloto de baixo risco é
  inelegível nesse contexto, mesmo que a flag antiga esteja ligada.
- Aprovação de material pela revisão recebe grant opaco emitido pelo
  middleware, ligado ao pedido POST exato de `/admin/review-data`. O
  servidor não aceita ator enviado no corpo ou uma string fabricada por
  chamada interna. Campanhas, editorial, criativos e respostas sociais
  geram recibo humano vinculado ao material exato, na mesma transação,
  e não são enviados a redes. A aprovação de catálogo e guia continua no
  fluxo de dois cliques C2. A migration 006 é requisito; sem ela não há
  fallback publicador.
- `reapprove_publication` permite re-revisar conteúdo legado analisado
  antes de C3 (sem recibo), com sessão, confirmação explícita, dois hashes
  C1, material atual e evidência elegível. Não duplica campanhas e não
  publica. Oferta expirada, seleção pendente, material substituído ou
  campanha cujo texto mudou exigem nova versão. Registros antigos não
  são apagados nem recebem recibos artificiais na migration. Resposta
  social só pode ser registrada como enviada se houver recibo correspondente.
- Editorial em fila de capacidade: `flushEditorialWaitlist` pode criar
  apenas campanha planejada, e somente se o recibo exato atual existir,
  além dos guardas de seleção/evidência e versão. Legado sem recibo
  permanece bloqueado. O recibo de conteúdo é independente da transição
  posterior de planejamento; não autoriza publicação.
- No Studio, aprovação ou reaprovação de versão antiga não publicada
  requer grant do POST `/admin/team-data`, versão exata, snapshot SQL
  completo e recibo na mesma transação que a aprovação. Alterar conteúdo
  invalida o recibo anterior. `humanReceipt` permite orientar a UI em
  revisões e Studio. Simulação não equivale a exportação/publicação.
- Os caminhos legados de Produção ficam explicitamente separados no
  código; não há alteração remota, push, deploy ou migration executada.

Validação local: 116/116 (104 integração, 2 C1 revisão, 7 P3/C2,
3 C3 revisão/Studio) com SQLite, login HMAC real, dados fictícios e
nenhuma chamada externa nos casos C3. Testes incluem guia não publicado,
ator forjado/replay/migration ausente, reaprovação de resposta e criativo
legados, versão vencida e backlog editorial sem recibo. O cron/Worker,
outros endpoints de publicação e testes visuais pertencem aos seus módulos.
