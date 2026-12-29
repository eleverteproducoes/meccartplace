# C2 – Aprovação de propostas separada de aplicação (Preview)

Escopo: correção local sobre C1; proposta de catálogo (inclusive texto/SEO) e guia.
Sem mudança em Produção, remotos, cron ou Worker.

- Em `/admin/review-data` no Preview, o corpo exige os dois hashes do C1,
  sessão humana real, identidade representativa e claim de deduplicação; a
  aprovação que muda site/guia precisa da revisão de vitrine exibida, além
  do grant V4 para catálogo. `autoVitrine:true` recebe 409.
- A aprovação prepara conteúdo a partir da proposta e vitrine existentes,
  valida a estrutura, mídias, parecer do CEO e fontes especiais. Em uma
  transação, a migration 005 permite registrar uma solicitação aprovada
  imutável com o responsável e snapshot da proposta e marcar a proposta
  `reviewed` (aguardando aplicação). Nenhuma revisão do site ou guia público
  é alterada neste clique. Conteúdo idêntico/em uso e referências inválidas
  falham sem aplicar. Texto e SEO não passam a depender de aprovação de preço.
- Aplicar em `/admin/site-release` requer segunda decisão humana e
  ID/hash exatos. O conteúdo é recalculado a partir do snapshot e da base,
  valida novamente a identidade, estado, CEO/votos, mídia, guia/produtos,
  e direitos da referência de foto; nenhuma geração de novo criativo ou
  publicação social nesta ação. Alteração posterior do mesmo guia, da
  vitrine ou dos votos invalida a solicitação. O histórico permanece,
  inclusive se a solicitação for descartada.
- A migration 005 é explícita. Se ausente, aprovação falha fechada com 503;
  não há fallback à publicação legada no Preview. C3 ainda deve fechar
  caminhos automáticos internos; C4 tratará tarefas posteriores e auditoria
  completa. Não promover alegando fechamento universal até esses portões.

Testes locais com SQLite real e cookie HMAC emitido pelo login: 113/113
(integração 104 + C1 revisão 2 + P3/C2 segurança 7). Cobrem aprovar texto/SEO
sem lançar revisão, clique de aplicação/replay, Basic/origem/hash/revisão
errados, preço independente, guia válido preservando base, HTML proibido,
migration ausente, guia existente com mesmo slug, alteração posterior
de votos/CEO, perda de direito ou mídia local e recusa de `autoVitrine:true`. Testes adicionais de
Editor/Sala e UI pertencem a seus módulos.
