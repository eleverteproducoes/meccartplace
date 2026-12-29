# Preview: publicação manual com identidade exata (P0)

Este procedimento prepara e, apenas após autorização específica, publica o **Pages Preview existente**. Nunca usa `deploy-preview.ps1` para publicar produção, nunca faz push automático, não modifica D1/Workers nem configurações do projeto. O estágio não envia raiz Git, código de servidor como arquivo público, SQL, MP4, ZIP ou arquivos de credenciais. A configuração temporária de Wrangler contém **somente** `env.preview` com o binding `TRAFFIC_DB` em `meccartplace-preview` (`3a5da994-77d2-4e4c-a090-e8493abbbcc2`). O parser exige também a entrada de produção correta no TOML fonte, mas remove essa entrada do artefato Preview.

## 1. Teste local, sem rede

Em uma cópia limpa e commitada do ramo de trabalho, rode:

```powershell
.\deploy-preview.ps1 -RamoFonte feature/command-center
```

Sem `-Publicar`, o script executa todos os testes Node, monta um staging externo da árvore de `HEAD` e termina. Não usa `npx`, Git remoto nem Cloudflare. O SHA completo opcional em `-CommitEsperado` também pode restringir a validação local. Os ramos fonte permitidos são explicitamente listados no script; `main`, branches desconhecidas ou detached HEAD são rejeitados.

## 2. Portão explícito, ainda somente leitura

Antes de publicar, obter autorização humana para o **SHA completo** e confirmar os IDs do deployment canônico de produção e do deployment atualmente servido pelo alias Preview. O código pode estar em `feature/command-center` (fonte), mas o único destino de upload é `feature/control-theme` (alias `https://feature-control-theme.meccartplace.pages.dev`). Nenhuma branch é enviada para Git por este procedimento. A referência remota do ramo fonte deve já apontar para o SHA aprovado; se ainda não foi enviada separadamente e com autorização, a publicação é bloqueada.

O comando abaixo é opcional e exige `CLOUDFLARE_ACCOUNT_ID` e uma credencial temporária **somente Pages Read**, no ambiente como `MECCARTPLACE_PREFLIGHT_TOKEN`. Não escreva o valor em arquivos, parâmetros, histórico ou mensagens. Revogue a credencial temporária ao concluir a janela autorizada.

```powershell
node scripts\preflight-preview.mjs inspect
```

O comando só faz GET da API oficial do projeto e dos deployments Preview, retorna um resumo sanitizado e não lê D1. Valida: repositório GitHub correto, produção `main`, builds automáticos prod/preview desativados, saída `public`, UUID dos dois bindings, deployment **canônico** de produção, e o alias exato do Preview. Não adivinha o deploy por ordem, `latest_deployment`, `idle` ou um URL parecido. Exige `uses_functions=true`, `commit_dirty=false`, status `deploy/success` e metadados de branch e commit. Aceita apenas o URL HTTPS exato (com ou sem `/` final) ou o hostname exato no campo `aliases`. Se uma informação obrigatória estiver ausente, o alias não estiver na primeira página de 100 registros ou a resposta real diferir, **pare** e confirme pela Cloudflare; não afrouxe o guard.

Documentação oficial consultada:
- [Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- [Configuração Wrangler/Pages](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)
- [Preview e aliases de branch](https://developers.cloudflare.com/pages/configuration/preview-deployments/)
- [Get Pages project](https://developers.cloudflare.com/api/pages/methods/get/?lang=typescript)
- [List Pages deployments](https://developers.cloudflare.com/api/pages/deployments/methods/list/)

Os testes usam fixtures do formato documentado e não provam que a conta real devolverá todos os campos. O preflight ao vivo foi deliberadamente **não executado** nesta etapa de desenvolvimento.

## 3. C4.1: portão de integridade e pausa do Worker Preview

A autorização de código não substitui autorização de rollout. Antes da execução de `-Publicar`, confira e registre backup privado do D1 **Preview** (UUID acima), integridade e contagens; confirme a aplicação das migrations pendentes 005–016 na ordem revisada. O script não aplica SQL, não desliga cron e não modifica automações. O Worker Preview precisa ter seus Cron Triggers removidos pela operação separadamente autorizada, sem tocar no Worker de produção. Mantenha a janela sem outras implantações, alterações de configuração, ações humanas de escrita ou coletores.

Para o preflight completo, a credencial temporária de leitura exige **Pages Read + D1 Read + Workers Scripts Read** (ou permissões de leitura equivalentes documentadas pela API). Nunca conceda escrita a essa credencial; a sessão Wrangler de implantação continua separada. `inspect` é apenas identificação do Pages, retorna `rolloutReady:false` e não é evidência para publicar.

O preflight completo:

- Lê o banco exclusivamente pelo UUID Preview já confirmado no binding Pages, confere nome/UUID, usa duas consultas SQL fixas **SELECT** na API D1 `POST /query` (a API usa POST para consultas, inclusive somente leitura). Exige metadados de execução sem escritas e resultado servido pelo primário. Não recebe SQL do operador, não inicializa schema, não executa migration nem aceitação de arquivo de prova/cache.
- Compara o DDL efetivo de tabelas, índices e gatilhos das migrations 001–016 e pré-requisito ERP com os arquivos versionados; normaliza apenas tokens de SQL, espaços e `IF NOT EXISTS` (mantém os literais). Não basta existir um gatilho com o nome correto. Verifica ausência de gatilhos adicionais sobre as tabelas protegidas, ressalvados nomes/targets de gatilhos legados revisados; estes entram no fingerprint do snapshot. Os dois marcadores transacionais de 015 devem estar vazios e sem gatilhos. A validação de todas as migrations não significa que os dados comerciais reais foram conferidos.
- Lê somente o Worker `meccartplace-automation-preview` por nome, seu deployment ativo e versão única de 100%, com metadados de handler exclusivamente `scheduled`, sem entrypoints adicionais e exatamente o vínculo D1 Preview, sem integrações de recursos não revisadas. Exige lista de Cron Triggers vazia.
- Revalida todas as informações após **20 minutos** de espera real (rara janela de implantação, não rotina diária). O serviço pode levar até 15 minutos para propagar remoção de cron; a evidência adicional é o heartbeat do D1 inalterado durante a janela, sem locks ativos de jobs na última leitura e sem marcadores transacionais. Se o heartbeat estiver ausente, se faltar um campo da API, se a resposta for antiga ou se o Worker voltar a executar, bloqueia. A pausa comprovada é observacional, não uma trava distribuída da Cloudflare. Não retome o Worker durante o pre/postflight.
- Confere novamente SHA local/remoto imediatamente antes do deploy, rejeita evidência com mais de dois minutos no relógio UTC e compara após o deploy o fingerprint D1, identidade/version do Worker, cron vazio e heartbeat. Não reinicia cron ao fim: retomada ou deploy do Worker exigem aprovação separada.

Fontes oficiais dos formatos usados: [Query D1](https://developers.cloudflare.com/api/d1/methods/query/), [Get D1](https://developers.cloudflare.com/api/d1/methods/get/), [List Worker Deployments](https://developers.cloudflare.com/api/workers/deployments/methods/list/), [Get Worker Script Version](https://developers.cloudflare.com/api/workers/legacy/scripts/versions/methods/get/), [Get Worker Cron Triggers](https://developers.cloudflare.com/api/workers/scripts/schedules/methods/get/), [propagação de Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/). Os testes injetam transporte e relógio virtuais, não esperam 20 minutos nem fazem chamada real. O retorno efetivo desses campos na conta ainda deve ser verificado. Se a API não informar versão/handlers ou execução primária sem writes, o portão falha de propósito; não improvise uma verificação por screenshot ou credencial mais ampla.

## 4. Publicação autorizada

Exige, além da credencial temporária de leitura completa acima, uma sessão/credencial de deploy Wrangler legitimamente autorizada para Pages. O script não cria token nem autentica automaticamente. Substitua os três placeholders abaixo por valores efetivamente conferidos e aprovados (não use SHA ou IDs de exemplos/testes):

```powershell
.\deploy-preview.ps1 -RamoFonte feature/command-center -Publicar -ConfirmarPreview `
  -CommitEsperado '<SHA completo autorizado>' `
  -ProducaoDeploymentEsperado '<UUID canônico de produção autorizado>' `
  -PreviewDeploymentAnterior '<UUID do alias Preview anterior autorizado>'
```

O script bloqueia árvore suja, SHA diferente, origem Git remota divergente, ramo fonte remoto sem o SHA exato, preflight não confirmado, produção ou Preview divergentes, e usa a versão Wrangler fixada e o destino `public --project-name meccartplace --branch feature/control-theme --commit-hash <SHA> --commit-dirty=false`. Não há comando `git push` ou publicação na branch `main`. A credencial de leitura não é repassada ao comando Wrangler. O staging é removido ao fim.

No pós-voo, lê novamente projeto/canonical, Preview, D1 e Worker pausado: exige novo deployment no alias, SHA esperado, `commit_dirty=false` e produção canônica inalterada. Se houver timeout, falha de upload, resultado ambíguo ou atraso na propagação, NÃO repita automaticamente; confira o deployment real. Pode repetir **somente a leitura** `node scripts\preflight-preview.mjs post <SHA> <ramo-fonte> <UUID-prod-anterior> <UUID-preview-anterior>` sem executar `deploy`.

A conferência pré/pós, mesmo com prova de pausa, não é transação com a Cloudflare: mantenha uma janela operacional sem implantações/configurações concorrentes. A revisão deve ainda confirmar no painel de Preview as rotas de login protegidas e funcionalidades da mudança pelo navegador. Se houver falha, pause; o deployment anterior foi anotado para retorno explícito aprovado, sem rollback automático de banco ou produção.
