# P2 — Dados confiáveis e economia de leitura (Preview)

## Escopo e recuperação
A base P0/P1 foi restaurada do pacote privado após reinício da nuvem; SHA-256 do ZIP verificado (a65ca168f9d85ad08855bf182a31a0de9b08fda600ade5a01063cfafc8127be0) e árvore Git P1 idêntica (3221f9fa5c1d0809aee1850711b7363670a1e5dc). Os identificadores dos commits reconstruídos mudam com a data do committer, não o conteúdo. Fonte remota anterior: feature/multiagent-preview 0830653. Branch isolada feature/command-center, nenhuma publicação, alteração de D1 remoto, Worker ou produção.

## Mudança de arquitetura
- /admin/command-center-queue: somente GET Preview autenticado, orçamento de até 13 SELECTs, limite de linhas/payload e estados explícitos; fila resumida de observações reais (não uma decisão de aprovação); atalhos separados. Aptidão de publicação não inferida por reviewed, ausência de alerta ou preço; verificar Sala de Publicação. Dados parciais e leitura indisponível são declarados. Sem escrita, ensure ou chamada a fornecedor.
- /admin/command-center-metrics: somente GET Preview autenticado, três consultas SELECT independentes: visualizações Meta na janela compatível (Facebook/Instagram, cobertura até 2 fontes e histórico marcado), cliques de saída e série diária conciliados em uma consulta / janela móvel de 7 dias, recebimentos de comissão (lançamentos financeiros por data de caixa). Compras sem unidade de pedido comprovada ficam indisponíveis. Dados faltantes, inconsistentes ou vencidos não viram zero; zero significa registro consultado, não ausência de pessoas ou vendas.
- Home lê ambos snapshots e preserva a consulta de alertas urgentes original (SELECT simples). UI exibe valor, estado, origem, período, observação, cobertura e detalhe. Nenhum novo POST, autorização de publicação, autoaprovação ou vínculo comercial.
- Scripts antigos permanecem acessíveis nas âncoras originais, mas só carregam quando o usuário abre aquela seção. Ao retornar à Home, evita polling legado. A busca global não carrega fontes operacionais pesadas enquanto está na Home.
- Leitura legada /admin/operator-data no Preview usa fachada SELECT-only; não cria tabela nem corrige schema em GET. Uma leitura compartilhada de catálogo/monitor/evidências por requisição; falhas ficam null/unavailable. Boletim aproveita fila deduplicada. Ausência de lançamento não é comissão R$0. Helpers com opção readOnly desativada por padrão: produção e Worker conservam comportamento anterior. Corrigido ciclo de imports ESM do resumo sem substituir regra.
- Nas âncoras antigas, módulos de resumo/funil/fila compartilham a requisição de operator-data por janela de 2s em memória da aba; refresh manual consulta novamente. Funil Preview não mostra "Liberado" com base apenas em ofertas/alertas. Evita chamada redundante a offers; exige conferência de versão/evidência na Sala.

## Medição comparável em Chrome local
P1: 18 GET de APIs na abertura de /admin (15 caminhos únicos), inclusive operator-data 3 vezes e review-data?alerts 2 vezes. P2: 3 GET — queue, metrics, alerts. Redução de 83,3% no número de requisições HTTP iniciais com o mesmo fixture HTTP 503 / observação 1,3s após shell pronto. Isso não equivale a afirmar redução de 83% em linhas D1, latência real ou custo de leitura. O código agrupa consultas e limita a leitura de cada fonte; SELECT com LIMIT ainda pode examinar mais linhas que retorna. Sem medição D1 após deploy, redução efetiva de linhas permanece pendente.

A consulta histórica de agent_samples na janela de 30 dias foi analisada em SQLite local; proposta de índice covering está documentada separadamente em docs/command-center-agent-samples-index-proposal.md. Nenhum SQL de migration foi aplicado nem adicionado ao pipeline de implantação. Validar no Preview com aprovação, medindo leitura e efeito na escrita, antes de considerar produção.

## Validação e segurança
- Todos os testes Node existentes + novos de contratos, falhas, leitura SQL real fixture, autenticação e acesso de origem.
- Chrome local em dimensões 320, 360, 390, 760 e 1280 (sem overflow em telas testadas); 16 páginas desktop/mobile e produção em HTML preservado; métrica zero real, dado vencido, fonte indisponível 503, refresh manual, janela/origem e moeda.
- Scripts legados testados em #trafego e #comando: load sob demanda, apenas um operator-data compartilhado, falha nunca libera publicação. Laboratório multiagente validado.
- Staging de arquivos rastreados isolado, sem segredos, backups, SQL, MP4 e dados de cliente; configuração única D1 Preview. Deploy real, testes físicos Windows/Android e métricas D1 antes/depois são pendências, por bloqueio anterior do OAuth na nuvem.

As capturas usam fixtures sintéticas marcadas TESTE; não são números reais da operação. P3 (decisões e fila exata) está fora desta aprovação.
