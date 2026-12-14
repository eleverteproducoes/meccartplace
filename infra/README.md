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
