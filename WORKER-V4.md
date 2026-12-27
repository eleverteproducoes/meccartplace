# Worker V4 — proteção do catálogo

Esta branch preserva a base cd9b52b e o patch implantado na versão 7e7dacb0. Não mesclar a base antiga inteira em main ou Preview. A alteração em lib/ai-team.js é destinada ao pacote do Worker. As versões atuais do Pages exigem autorização administrativa individual e devem conservar essa proteção.

## Antes de qualquer futuro deploy do Worker

Tanto em main quanto em feature/control-theme (Preview), verificar o pacote final. O cron, os agentes e o Conselho podem votar, mas não podem aplicar propostas de catálogo, emitir autorização administrativa ou gravar revisões da vitrine. Foto e galeria devem permanecer pendentes mesmo com piloto e equipe habilitados. O piloto pode tratar social_creative e seo_guide. Bloquear a publicação se a regressão reaparecer.

Na verificação de 27/12/2026, main em eb1964d e Preview em 1ea6773 já excluíam o catálogo de approveLowRisk. Nos dois casos, o único chamador de applyApprovedProposals era reviewAgentUpdate, com autorização individual consumida para a proposta e revisão específicas. Os dois pacotes locais do Worker excluíram essa função e a escrita de revisões.

## Reproduzir o ensaio histórico sem publicar

Usar Node 26 e Wrangler 4.173.1. Em três diretórios irmãos, preparar a base cd9b52b em original, esta branch em corrigido e o Pages eb1964d em pages. O Pages fornece os módulos e a migração de preços usados apenas no SQLite em memória. Na raiz de cada uma das duas cópias do Worker, executar o comando abaixo substituindo DESTINO por ../../antes ou ../../depois, respectivamente. O caminho é relativo a automation-worker.

~~~sh
wrangler deploy --dry-run --config automation-worker/wrangler.toml --outdir DESTINO
~~~

Na raiz de pages executar o ensaio offline.

~~~sh
node ../corrigido/tests/worker-v4.mjs ../antes/index.js ../depois/index.js
~~~

Os 23 testes incluem controles positivos da falha na base antiga. A rede é bloqueada e as respostas externas são simuladas. Os hashes fixos verificam a reprodução exata dos dois pacotes. Para uma versão futura, repetir os cenários comportamentais com o novo pacote em ensaio separado, preservando estes controles históricos. Um hash diferente por si só não indica a volta da falha.
