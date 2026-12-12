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

## OAuth Mercado Livre (nova integração)
- Em produção, configure MELI_CLIENT_ID e MELI_CLIENT_SECRET (secret) tanto no Pages quanto no Worker.
- Gere localmente uma chave aleatória de 32 bytes em base64url sem padding (43 caracteres) e configure o MESMO secret MELI_TOKEN_KEY nos dois ambientes. Não publique a chave; a troca da chave exige reautorização. Não use segredo gerado a partir do nome da empresa.
- Após revisão e publicação em produção, abra https://meccartplace.pages.dev/admin/infraestrutura e escolha Conectar Mercado Livre. O redirect registrado deve ser https://meccartplace.pages.dev/admin/oauth/callback. Use a conta autorizada para testes. As tabelas OAuth são inicializadas na primeira conexão.
- Tokens ficam cifrados no D1; renovação ocorre sob o lock da automação quando a validade estiver próxima do fim. Remova MELI_ACCESS_TOKEN estático, caso exista, para usar o fluxo novo.
- MELI_AFFILIATE_OFFERS continua necessário nos dois ambientes para comparar ofertas previamente aprovadas. Valide permissões e anúncios efetivos antes de uso comercial.
- Testes pendentes: autorização real, PKCE, persistência, renovação, expiração e cron no ambiente Cloudflare. Não considerar o fluxo validado apenas com o código publicado.
- O token OAuth Meta/Instagram também é cifrado no D1, com uma chave AES-GCM derivada por HKDF de `MELI_TOKEN_KEY`. Mantenha o mesmo segredo em Pages e Worker dentro de cada ambiente. Em Preview, use somente uma chave do Preview. Os tokens sociais antigos são migrados na primeira leitura pelo Worker quando a chave válida está disponível; sem ela, o fluxo falha fechado e pede reconexão.
