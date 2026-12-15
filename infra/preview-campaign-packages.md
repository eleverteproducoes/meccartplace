# Pacotes de campanha · somente Preview · R$ 0

Vínculo: Wan Windows e FFmpeg montam um pacote completo; o Supabase **privado** leva somente cópias temporárias até o painel. A [Central](https://feature-control-theme.meccartplace.pages.dev/admin/aprovacoes?aba=pacotes) compara Feed/Reel/Story/WhatsApp; aprovar não publica. A [Sala](https://feature-control-theme.meccartplace.pages.dev/admin/publicacao#pacotes-publicacao) permite baixar material aprovado, sem envio automático, e marcar campanha concluída **após** conferir um post recente na própria conta autorizada do Instagram com a legenda aprovada. WhatsApp copia texto + link de afiliado, sem enviar nem gerar confirmação de publicação. Os três originais/editados permanecem no PC.

## Configuração, somente se o Supabase aceitar o plano Free sem cartão

1. Use projeto dedicado **Free**, sem cartão, upgrade ou add-on. Crie o bucket privado `campaign-preview` (MP4, JPEG, PNG; limite por objeto 6.000.000 bytes; não conceda acesso público ou policies a usuários anônimos). No D1 ficam somente snapshot, versão, direitos/processo, paths, tamanhos, hashes, e evidência; nenhuma URL assinada é persistida.
2. **Pages Preview + Worker Preview:** `CAMPAIGN_PACKAGES_ENABLED=1`, `SUPABASE_URL` (origem HTTPS `*.supabase.co` exata do projeto), `SUPABASE_STORAGE_BUCKET=campaign-preview`, `SUPABASE_SECRET_KEY` (`sb_secret_…` como segredo, exclusivamente servidor). Não configure variáveis na produção. No Worker use secrets/variáveis persistentes para não se perderem no próximo deploy; manter o D1 Preview já ligado. A função de limpeza usa o cron existente, a cada cinco minutos, e só roda no Worker Preview com todos os segredos presentes.
3. **Pages Preview + Windows:** gere uma `WAN_CAMPAIGN_SYNC_KEY` diferente da chave do coletor e grave-a como segredo da Pages e no arquivo local privado. Nunca envie chaves por chat. Veja [como rodar o script](../tools/maya-wan/PACOTES.md). Para o perfil Windows, `WAN_SUPABASE_PROJECT_URL` opcional fixa o host esperado sem armazenar a chave privilegiada.
4. Sem configuração completa, a aba indica desativada, os endpoints bloqueiam upload, e o build local continua. A cota interna é três pacotes em aberto, 100 MB incluindo mídia à espera de coleta, e até 13 MB por pacote. O plano Free pode pausar por inatividade, restringir uso ou esgotar tráfego; não habilite faturamento. Tente novamente após retomar projeto ou use só o modo local.

## Segurança e rechecagens

A oferta só pode começar se for aprovada no ERP e a fonte oficial do **mesmo anúncio, mesmo vendedor**, em BRL, confirmar preço e disponibilidade, sem usar evidência antiga do coletor. Hoje, o gate oficial já existente cobre apenas Mercado Livre onde houver vínculo de cotação autorizado; Shopee não pode emprestar a cotação de outro parceiro. Reaproveita aprovação comercial, seleção, limite de campanhas e prova do link de afiliado. Muda o preço, o anúncio, o vendedor ou o destino: bloqueia registro, aprovação/liberação ou exige nova versão, sem reciclar a antiga.

Os uploads assinados não permitem sobrescrever. Antes de registrar, o servidor confere MIME, tamanho e SHA-256 dos três objetos. Os vídeos carregam sob demanda via rota administrativa same-origin com Range. A referência do PC é opaca, sem expor caminho local. Não publique os URLs de prévia: o arquivo deve ser enviado à plataforma pelo operador.

Rejeição, publicação confirmada ou sete dias tornam as cópias inacessíveis imediatamente no painel. A limpeza apaga todos os caminhos exclusivos do pacote e confirma remoção, mantendo o histórico. Após um descarte muito rápido, a exclusão física pode aguardar o fim dos tokens de upload já emitidos (até duas horas + margem). O worker retoma exclusões interrompidas e limpa reservas vencidas abandonadas; jamais toca nos arquivos locais. Se houver projeto pausado ou remoção recusada, o histórico permanece e a remoção é reavaliada pelo cron.

## Validação

`node --test tests/integration.test.js tests/campaign-package-storage.test.mjs tests/wan-campaign-sync.test.mjs` e `node tests/campaign-packages.browser.mjs` com Playwright. O primeiro teste real deve usar pacote elegível já autorizado, nunca oferta fabricada ou conta de produção; antes dele, execute a simulação sem rede. Nunca use o script de teste para publicar.
