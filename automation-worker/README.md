# Executor de rotinas MECCARTPLACE

O cron verifica regras persistidas a cada 15 minutos. O painel configura frequência e execução manual.

## Preview isolado

Na ramificação feature/control-theme, use:

    npx.cmd wrangler deploy --config automation-worker/wrangler.preview.toml

O nome do Worker é meccartplace-automation-preview e o binding aponta somente para meccartplace-preview. Não configure credenciais reais do Mercado Livre nesse ambiente. Confira o sinal do Worker na central de automações.

O token OAuth social é cifrado no D1 com AES-GCM e uma chave derivada por HKDF de `MELI_TOKEN_KEY`. Configure o mesmo segredo aleatório de 32 bytes em base64url, sem padding, no Pages Preview e neste Worker Preview. Se o segredo estiver ausente ou diferente, novas conexões sociais não serão salvas e os tokens antigos não serão usados. Um token social legado em texto claro é cifrado automaticamente na primeira leitura bem-sucedida; não remova a chave depois da migração.

## Produção

Não implante a configuração de produção antes da aprovação dos testes. O arquivo wrangler.toml nesta pasta aponta para o D1 de produção. Credenciais do Pages e Worker são separadas. Preserve secrets existentes.

Backups programados são cópias do conteúdo no mesmo D1, não recuperação completa de desastre. Relatórios não incluem credenciais.
