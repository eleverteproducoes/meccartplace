# Deploy Pages de producao (Portao B, NAO executar ainda)

Este script prepara somente os blobs rastreados do commit e usa staging externo. O candidato
pode ser validado **localmente**, depois de commitado, com:

```powershell
.\deploy-production.ps1 -ValidarCandidata
```

Sem `-Publicar`, nenhuma chamada remota e nenhuma publicacao. O deploy real exige branch
`main`, hash de commit completo autorizado, backup completo verificado, migrations 002/003/004
aplicadas e aprovadas, e ID exato do deploy anterior. O script **nao** realiza push, merge,
backup/migration de banco, alteracao de Worker ou mudanca de configuracao do Cloudflare.
Nao execute antes da aprovacao separada do Portao B.

Antes de executar `-Publicar`, confirme a configuracao do projeto Pages e desative seus
builds automaticos de producao e Preview, mediante autorizacao especifica. O preflight
tambem exige um token temporario com Cloudflare Pages Read e D1 Read para a conta certa,
em `MECCARTPLACE_PREFLIGHT_TOKEN`, e o ID de conta em `CLOUDFLARE_ACCOUNT_ID`. Nao
salve nenhum segredo no repo nem no comando literal. O token pode ser revogado depois.
Wrangler usa a autenticacao dele para o deploy. Se o preflight nao confirmar main, builds
desligados, output public, TRAFFIC_DB com UUID aprovado de meccartplace-traffic e o deploy
anterior, a publicacao e interrompida.

Modelo apenas para revisao (dados a preencher depois de aprovado Portao B):

```powershell
.\deploy-production.ps1 -Publicar -ConfirmarPortaoB -ConfirmarBackupMigrations `
  -CommitEsperado '<hash-main-autorizado-40-caracteres>' `
  -DeploymentAnterior '<uuid-do-deploy-anterior>'
```

Apos publicacao, smoke conforme plano aprovado. Rollback Pages pelo deploy anterior,
sem rollback destrutivo de D1. O staging exclui raiz arbitraria, .env, arquivos soltos,
SQL, ZIP, MP4, testes, backup, Worker e codigo servidor da pasta public.
O toml do staging leva somente o binding D1 de producao confirmado por nome e UUID;
o toml original do repositorio nao e alterado, preservando o Preview existente.
