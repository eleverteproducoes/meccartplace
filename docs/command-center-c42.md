# C4.2 — leitura segura do Preview (somente local)

Dois ajustes estritamente no preflight Pages, sem alterar configurações, staging, Worker, D1 ou código do painel.

- Build: `public` e `./public` permanecem aceitos. A configuração observada no painel do Cloudflare com os três campos próprios `destination_dir`, `build_command` e `root_dir` explicitamente iguais a `""` também é aceita, somente se as travas existentes confirmarem que os builds automáticos de produção estão desabilitados (`false`) e Preview está em `none`, o repositório/main e os vínculos D1 são os esperados, e a implantação canônica de produção é válida. Ausência de qualquer campo, espaços, nulo, ponto ou comando/raiz não vazios nesse modo bloqueiam. Essa exceção não autoriza construir da raiz: o pacote continua sendo gerado do staging público isolado revisado.
- Deployments: API Pages no endpoint oficial com `env=preview&page=N&per_page=25`. O limite documentado de 25 evita o HTTP 400 observado com 100. A leitura percorre até 40 páginas (1000 registros), valida o contrato `result_info` (todos os campos obrigatórios para esta validação, embora opcionais na especificação do serviço; a presença real será confirmada somente na futura leitura autorizada), identidade UUID, projeto, ambiente, duplicidade e completude; qualquer dúvida bloqueia em vez de presumir a implantação ativa pela primeira linha. A escolha é somente pelo alias exato único. Duas varreduras completas com comparação de campos de identidade/segurança e uma segunda leitura do projeto reduzem risco de inconsistência mesmo sem alterar o total. Não constituem uma transação atômica com o Cloudflare; mudança percebida faz parar, não efetuar retry ou deploy. Se o serviço devolver metadados com semântica diferente do filtro Preview, não relaxar a validação sem nova revisão.
- O resumo não inclui tokens ou valores de variáveis privadas. Não há chamadas remotas nos testes: o transporte é injetado e todas as respostas são sintéticas.

Referência oficial: https://developers.cloudflare.com/api/pages/deployments/methods/list/

Validação local: `node --test tests/preflight-preview.test.mjs`; suíte existente e dry-run local de staging permanecem obrigatórios. O rollout remoto ainda precisa de autorização e inspeção reais do Preview, gate D1/Worker e demais condições já vigentes.

## C4.3 — limite local ampliado

Ajuste aprovado apos observar 508 registros (21 paginas) no Preview: 40 paginas de 25, total maximo 1000 por varredura; 1001 bloqueia. As duas varreduras, contrato integral de metadados e demais travas permanecem identicos. Nenhuma chamada remota nesta validacao local.

## C4.4 — alias nulo explicito

A leitura autorizada mostrou 508 entradas no historico (456 com deploy bem-sucedido e alias explicitamente nulo, 46 nao implantadas com alias nulo, 6 arrays). O valor JSON null explicito agora significa sem alias, inclusive em deploy historico bem-sucedido. Ausente, undefined ou array malformado continuam bloqueados. Somente o alias exato unico, em deploy valido com Functions, pode identificar o Preview. Null, [] e arrays nao vazios continuam distintos nas impressoes das duas varreduras; qualquer mudanca percebida bloqueia, sem retry. Nenhuma chamada remota nesta validacao local.
