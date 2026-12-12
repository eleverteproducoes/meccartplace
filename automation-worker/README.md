# Executor de rotinas MECCARTPLACE

O cron verifica regras persistidas a cada 15 minutos. O painel configura frequência e execução manual.

## Preview isolado

Na ramificação feature/control-theme, use:

    npx.cmd wrangler deploy --config automation-worker/wrangler.preview.toml

O nome do Worker é meccartplace-automation-preview e o binding aponta somente para meccartplace-preview. Não configure credenciais reais do Mercado Livre nesse ambiente. Confira o sinal do Worker na central de automações.

## Produção

Não implante a configuração de produção antes da aprovação dos testes. O arquivo wrangler.toml nesta pasta aponta para o D1 de produção. Credenciais do Pages e Worker são separadas. Preserve secrets existentes.

Backups programados são cópias do conteúdo no mesmo D1, não recuperação completa de desastre. Relatórios não incluem credenciais.
