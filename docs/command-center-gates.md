# Command Center — P0 / P1

Escopo aprovado por Igor em 28/12/2026: P0 (segurança de implantação) e P1 (experiência visual do painel), exclusivamente Preview. Não autoriza alteração em produção, Worker, migração D1, publicação comercial ou pagamentos. Branch de trabalho `feature/command-center`, base isolada `0830653e620996ff0d74eacd0efd98cc17497d58`, derivada da Obsidiana `ac994b5`. Produção e as branches existentes permanecem intactas.

## Manifesto funcional (URLs já existentes)

As rotas e âncoras antigas devem continuar funcionando. Os itens de navegação priorizam fluxos de trabalho; as páginas especializadas permanecem acessíveis pelo menu, busca ou links de contexto. Não mover endpoints de escrita para a home.

| Destino | Rota de entrada | Implementação |
|---|---|---|
| Hoje | `/admin` | `functions/admin/index.js`, `assets/obsidian.js` |
| Aprovações | `/admin/aprovacoes` | `functions/admin/aprovacoes.js`, `functions/admin/review-data.js`, `functions/admin/erp-data.js` |
| Publicação | `/admin/publicacao` | `functions/admin/publicacao.js`, `functions/admin/review-publication.js` |
| Catálogo | `/admin/editor#catalogo` | `functions/admin/editor.js` |
| Ofertas | `/admin/ofertas` | `functions/admin/ofertas.js`, `functions/admin/collection-health.js` |
| Parceiros | `/admin/parceiros` | `functions/admin/parceiros.js` |
| Conteúdo | `/admin/criativos` | `functions/admin/criativos.js` |
| Campanhas | `/admin/marketing` | `functions/admin/marketing.js` |
| Redes | `/admin/conexoes` | `functions/admin/conexoes.js` |
| Resultados | `/admin/marketing#desempenho` (âncora existente), `/admin/inteligencia` | `functions/admin/marketing.js`, `functions/admin/inteligencia.js` |
| Equipe | `/admin/equipe` | `functions/admin/equipe.js` |
| Laboratório | `/admin/equipe#multiagent-pilot` (somente origem Preview) | `lib/multiagent-pilot-panel.js` |
| Conselho | `/admin/sala` | `functions/admin/sala.js` |
| Financeiro | `/admin/financeiro` | `functions/admin/financeiro.js` |
| Conciliação | `/admin/affiliate-reconciliation` | `functions/admin/affiliate-reconciliation.js` (Preview) |
| ERP | `/admin/erp` | `functions/admin/erp.js` |
| Automações | `/admin/automacoes` | `functions/admin/automacoes.js` |
| Segurança | `/admin/seguranca` | `functions/admin/seguranca.js` |
| Infraestrutura | `/admin/infraestrutura` | `functions/admin/infraestrutura.js` |

A estrutura detalhada do menu deve ser referenciada a partir do manifesto de navegação na implementação; esta tabela documenta responsabilidades, não substitui o código nem autoriza uma rota de mutação.

## Evidências de pré-check, 28/12/2026 23h17 BRT (só leitura)

Painel Cloudflare D1, Preview identificado pelo UUID `3a5da994-77d2-4e4c-a090-e8493abbbcc2` e nome `meccartplace-preview`. Consulta executada:

```sql
SELECT auto_approve_low_risk, auto_schedule_creatives, auto_pause_broken_offers, emergency_stop, version
FROM store_autopilot_settings
WHERE id=1;
```

Retorno real: `0 | 1 | 1 | 0 | 4`. Aprovação baixa automática desligada; agendamento automático de criativos e pausa de ofertas quebradas ligados; parada de emergência desligada. Nenhuma destas flags foi alterada. Não se deve afirmar que todas as automações estão desligadas. Não foi consultada a configuração atual de produção nesta etapa.

A tela Cloudflare de uso mostrou 4M linhas lidas e ~99k consultas nas últimas 24 h do Preview; o quadro diário UTC naquela consulta mostrou 184,81k linhas lidas no total da conta, limite de 5M/dia, 1,37k linhas escritas de 100k/dia. Janelas diferentes: 4M nas últimas 24h não significa consumo de 4M no dia UTC atual. A consulta de agregação de `agent_samples` apareceu como aproximadamente 1,6M linhas lidas naquele intervalo. P2 deve reduzir custo de leitura de modo mensurável; não ativar novas rotinas para "testar". Nenhuma mudança de quota, plano, banco ou Worker.

## Riscos mantidos para portões posteriores

- `functions/admin/site.js`: PUT/PATCH gravam versões e `enqueuePostPublishTasks` usa `.catch(() => {})`. Não se resolve via aparência. Auditar e corrigir autorização exata e tratamento de erro/outbox em P3/P4 próprio, com fixtures e aprovação.
- `lib/ai-team.js`: caminho `approveLowRisk` pode marcar criativo como reviewed e liberar guia quando habilitado. Flag Preview está 0 agora; reforçar o servidor em portão específico, preservar proteção ERP/V4.
- `lib/operator-queue.js`: alguns erros viram zero/lista vazia. Corrigir contrato de dado indisponível em P2; não adicionar métricas novas inferidas.
- `assets/obsidian.js`: manter os endpoints de leitura existentes em P1; consolidar chamadas e invalidar cache/estado parcial em P2.
- `lib/social-metrics.js`/experimentos/atribuição: granularidade por postagem ainda pendente, não inferir venda pelo clique da bio.

## Aceite P0/P1

- Staging separado, allowlist, sem MP4/SQL/credencial/backup/raiz; bloqueio de branch de produção e banco incorreto.
- Não publicar sem conferir versão remota, alias Preview, produção canônica, config e autorização de acesso. Não alterar build automático.
- Shell responsivo em 320/360/390/760/1280/1440 px; menu legível, telefone sem overflow, busca/teclado, rotas antigas e tema claro/escuro, mantendo visual anterior na produção.
- Sem novas ações mutáveis, sem chamadas aos provedores, sem migração em GET. Teste possivelmente simulado com fixtures, não se confunde com aprovação dos dados reais.
- Smoke de um deploy real e Android físico continuam pendentes até acesso autorizado ao ambiente de publicação. O bloqueio de autenticação da nuvem não justifica publicar por rota insegura.
