# MECCARTPLACE — Fundação operacional

## Arquitetura
- Pages: vitrine, API pública, editor e painel Tabler.
- D1: dados do catálogo versionado, métricas agregadas e estado da automação.
- Worker: atualização de ofertas a cada 15 minutos, com validação de anúncios previamente autorizados.
- GitHub: versionamento; alterações futuras em branches e revisão antes de publicar.

## Ativação
1. No projeto Pages, confirme o D1 atualmente vinculado como TRAFFIC_DB (produção).
2. No PowerShell, execute `npx.cmd wrangler d1 list`. Compare nome e UUID com o vínculo do Pages. Não crie outro banco se já houver um.
3. Faça backup antes de qualquer alteração: `npx.cmd wrangler d1 export NOME_DO_BANCO --remote --output=../meccartplace-backup.sql`. Não envie o backup ao Git.
4. Aplique o esquema idempotente: `npx.cmd wrangler d1 execute NOME_DO_BANCO --remote --file=./infra/001-foundation.sql`.
5. Em automation-worker/wrangler.toml, descomente [[d1_databases]], binding, database_name e database_id e preencha com o MESMO banco.
6. Configure os secrets do Worker conforme automation-worker/README.md, sem expor valores. Se usar execução manual via Pages, configure as credenciais também nesse ambiente. Tokens precisam de renovação por fluxo OAuth autorizado.
7. Execute `npx.cmd wrangler deploy --config automation-worker/wrangler.toml`. Confirme o cron e os logs no painel Cloudflare.
8. Após publicar o código Pages, acesse /admin/health para checar tabelas, vínculo e última execução. O endpoint não mostra valores secretos; a presença de secrets em Pages não comprova configuração do Worker.

## Critérios para avançar
- Backup disponível, tabelas verificadas, vitrine e painel funcionando.
- Cron executado com sucesso e oferta autorizada confirmada; não confundir status OK sem ofertas com integração comercial validada.
- Verificar falhas, renovação OAuth, limites de API e custo operacional.
- Próximos módulos: catálogo normalizado e parceiros; histórico de preços e auditoria; CMS/DAM (R2); analytics com consentimento conforme aplicável; autenticação individual/MFA e controle de acesso; testes e monitoramento.
- A plataforma continua como afiliada: cliques não equivalem a vendas/comissões; usar relatórios autorizados dos parceiros.

## OAuth Mercado Livre

### Preview

- Use uma aplicação e um usuário de teste aprovados no DevCenter. Habilite PKCE S256 e apenas os escopos `read` e `offline_access`, com as permissões funcionais necessárias para ler os recursos usados pelo monitor.
- Cadastre exatamente `https://feature-control-theme.meccartplace.pages.dev/admin/oauth/callback` como Redirect URI. Configure `MELI_OAUTH_ORIGIN` no Pages Preview para a origem correspondente. A configuração do Worker Preview já declara essa origem.
- Configure o mesmo `MELI_CLIENT_ID`, `MELI_CLIENT_SECRET`, `MELI_TOKEN_KEY` e `MELI_EXPECTED_USER_ID` no Pages Preview e no Worker Preview. O último é o ID numérico do usuário de teste. Preserve a chave do Preview que já existe. Para uma instalação nova, a chave deve ter 32 bytes aleatórios em base64url sem padding.
- Abra `/admin/infraestrutura` e conecte pelo navegador seguro com o usuário de teste. O callback confere o ID da conta e os escopos no servidor. A troca de chave, de conta ou um token revogado pode exigir nova autorização.
- Configure `MELI_AFFILIATE_OFFERS` no Pages Preview e no Worker Preview para consultar somente anúncios previamente aprovados. Use o mesmo link na configuração e no catálogo. Confirme uma consulta bem-sucedida e a presença da oferta esperada antes de considerar o monitor validado.
- O Preview usa OAuth para a conta configurada. Os tokens são cifrados no D1. Os registros de autorização e renovação guardam resultado e horário por 30 dias, sem tokens nem dados do perfil. A administração atual usa conta compartilhada, de modo que essa trilha não identifica operadores individuais.

### Produção

- Prepare a configuração equivalente somente após a aprovação explícita para produção. Use um aplicativo, uma conta e uma chave separados para produção. O redirect de produção é `https://meccartplace.pages.dev/admin/oauth/callback`.
- As credenciais sociais usam uma chave AES-GCM derivada por HKDF de `MELI_TOKEN_KEY`. Preserve a chave do ambiente para manter os vínculos existentes.

## Deploy seguro: Preview / produção

O Preview usa exclusivamente `feature/control-theme` e o alias
`https://feature-control-theme.meccartplace.pages.dev`. Não usar a branch `preview`
nem publicar a raiz do checkout: ela pode conter scripts, arquivos privados e backups.

1. Revise `git status --short --branch`, `git diff` e arquivos não rastreados; mova backups
   confirmados para fora do repo, sem apagar e sem usar `git clean -fdx`.
2. Faça um commit local da mudança revisada e rode `./deploy-preview.ps1` no PowerShell.
   Sem parâmetro, só executa testes e constrói uma pasta temporária, que é descartada.
3. Antes de qualquer push, confirme no Cloudflare Pages que a branch de produção é
   `main` e que builds automáticos do Preview estão pausados ou usam uma saída
   de build segura. Um push pode por si só disparar o deploy Git. Não altere a configuração
   de produção. Confirme também os vínculos D1 e Worker de cada ambiente.
4. Com autorização explícita, faça `git push origin feature/control-theme` e, se for
   o fluxo manual, `./deploy-preview.ps1 -Publicar -ConfirmarProducaoMain`. O script só publica o commit confirmado
   no remoto, depois da confirmação explícita da configuração e da conferência do último deploy de produção em main. Valide hash implantado, /admin/health,
   login, vitrine, preço e fila de aprovação no Preview, sem testar mutações com dados reais.
5. Uma promoção posterior a main é uma decisão independente: revisar divergência,
   testes e migrations; não mesclar nem publicar automaticamente.

O staging usa exclusivamente blobs registrados no commit. A pasta pública contém os
arquivos de site permitidos, `assets/` e `produto/`; funções e imports são compilados
fora da pasta pública. ZIPs/backups, .env, dados locais, scripts, infra, testes e Worker
não fazem parte do upload. Nenhuma mídia de vídeo é colocada no D1.

## Meta: publicar manualmente no Facebook

O modo de autorização e envio direto do Facebook pelo app foi desativado no Preview;
callbacks antigos de autorização são bloqueados antes da troca de token, e o publicador
não usa tokens existentes. Não revogamos conexões salvas nem históricos. Use a Meta
Business Suite para publicação manual. Instagram mantém os modos de escopo mínimo
(leitura/comentários e publicação separada) e as validações de conta/estado existentes.
Confirme em Redes e conexões que o ID numérico de `instagram_business_account` é o
mesmo de `instagram_inbox_settings.account`. Não exponha credenciais ou tokens.

## Atribuição por origem (Commit 2)

A migration é aditiva e idempotente, sem alterar a tabela `traffic`. Não renomeie
nem recalcule os registros antigos: a origem antiga não é conhecida.
No Windows, após aprovação de cada ambiente, faça backup do D1 correspondente
fora do repositório, confirme o vínculo TRAFFIC_DB e execute apenas seu comando.

**Preview (somente após autorização):**

```powershell
npx.cmd wrangler d1 execute meccartplace-preview --remote --file=./infra/002-traffic-sources-preview.sql
```

**Produção (aprovação independente; nunca durante teste Preview):**

```powershell
npx.cmd wrangler d1 execute meccartplace-traffic --remote --file=./infra/002-traffic-sources-production.sql
```

As migrations são iguais por construção e contêm apenas CREATE TABLE IF NOT EXISTS.
Se a tabela nova faltar, o endpoint continua gravando os totais antigos.
A tela Tráfego mostra indisponibilidade da atribuição, sem fingir que ela é zero.
Os registros anteriores à migration ficam sem origem, não classificados como diretos.
O resumo de sete dias só consulta quando aberto ou ao atualizar, não a cada 15 segundos.

Exemplos para compartilhar (em produção somente após implantação autorizada):
`/links?src=ig_reels`, `/links?src=ig_stories`, `/links?src=bio`,
`/guia?src=guia`, `/produto/redmi-buds-6-play?src=whatsapp`.
A origem é preservada entre páginas internas; a URL externa de afiliado não é modificada.
Campanhas antigas e UTM continuam sendo aceitos; UTM de rede genérica sem formato
não comprova Reel/Story. Cliques sem origem conhecida não viram cliques de um canal.
O canal é sinal de entrada por link, não identidade da pessoa nem prova de venda.

No Preview, o botão de copiar WhatsApp usa /ir com ID, versão e uma impressão
do anúncio exato aprovado. Nunca aceita uma URL externa fornecida pelo visitante.
No clique, revalida campanha, revisão, produto e destino, registra src=whatsapp
e redireciona ao afiliado original. Robôs e prévias sem navegação humana não
contam como cliques; navegadores que não sinalizam a interação exibem um botão
explícito. Se a versão ou anúncio mudar, bloqueia o redirecionamento. Não envia
mensagem nem publica na rede automaticamente.

## Coleta robusta e saúde de preços (Commit 3)

Migration **aditiva**, com comandos separados por ambiente. Não executar sem
autorização e backup D1 prévio.

**Preview (obrigatória antes de usar o novo coletor):**
```powershell
npx.cmd wrangler d1 execute meccartplace-preview --remote --file=./infra/003-price-collection-preview.sql
```

**Produção (somente após aprovação específica da implantação):**
```powershell
npx.cmd wrangler d1 execute meccartplace-traffic --remote --file=./infra/003-price-collection-production.sql
```

O novo protocolo 2 não grava nada sem a migration, não cai silenciosamente no
coletor antigo e só aceita o Preview. `x-sync-key`, pausa automática e limite de
15 produtos por envio são preservados. Cada tentativa individual usa uma transação
D1: histórico pendente de aprovação, reputação e recibo de sucesso juntos; erros
não renovam a observação. Registra apenas o último resultado por produto, link e
executor (Windows, Termux ou outro), a última coleta válida anterior, ID do anúncio
e observação, não HTML, dados pessoais ou tokens. A origem histórica
`win-collector` continua nas notas para respeitar os triggers ERP; a origem
efetiva fica em `erp_sync`, na tentativa e nos metadados da decisão.

A extração somente aceita uma oferta JSON-LD em BRL, estoque explícito, título
e variantes coerentes e identidade do anúncio após redirecionamentos limitados.
Uma prova existente para o mesmo link restringe a identidade; ela não é renovada.
Cards recomendados, perfil social, preços agregados/parcelas, CAPTCHA, variantes
incompatíveis, falta de evidência e rede indisponível resultam em falha individual.
A reputação vem apenas do vendedor da oferta; nota do produto não é reputação.
Dados que o vendedor não informa permanecem pendentes. Não usa API/SaaS pago.

Windows PowerShell (Node 22+, sem imprimir a chave):
```powershell
Set-Location "$HOME\Desktop\meccartplace"
node sync-precos.mjs
# Quando MECCART_SYNC_KEY já estiver carregada de modo seguro:
node sync-precos.mjs --auto
# O lançador existente usa agora o mesmo Node:
.\sync-precos.ps1 -Auto
```

Termux (Node 22+, mesma chave do Preview carregada com read -s):
```bash
cd ~/meccartplace
node sync-precos.mjs
# Modo de rotina, apenas se MECCART_SYNC_KEY estiver configurada:
node sync-precos.mjs --auto
```

A saúde da coleta usa a última observação tecnicamente válida do link atual:
coleta estruturada com recibo, cotação exata/manual confirmada ou histórico
oficial com anúncio correspondente. Uma coleta válida pode estar **pendente de
aprovação**. A idade não é a validade comercial e não estende os prazos 1h oficial
e 24h demais. Contagens >12h e >24h são cumulativas e só incluem coletas datadas;
os nunca coletados, sem evidência e falhas recentes aparecem separadamente.
Se o anúncio mudar, registro do link anterior não conta. O antigo Windows com
regex continua compatível no servidor, mas uma observação pendente sem evidência
não é considerada saúde válida. Use a nova versão nos dois dispositivos.
