# Conferência rápida no navegador — Preview (Commit 4)

- Central de Aprovações → Preços e decisões ERP → Fila de Hoje; destino direto `/admin/aprovacoes?aba=erp#fila-hoje`.
- Sessão administrativa assinada, origem exata, HTTPS, JSON; chave de sincronização não é usada pelo navegador.
- Abra o anúncio cadastrado em nova aba. Identidade exata do vendedor/anúncio é necessária. Se não houver referência validada, o card bloqueia o envio até conferência do cadastro.
- Informe valor em BRL sem cupom, disponibilidade e condição; confirme. Campos opcionais: vendedor, variante, referência textual sem dados pessoais.
- Cotação regular entra em revisão pendente. Pix é registrado como condicional, sem liberação de preço genérico; confira preço regular para aprovar. Indisponível/não confirmado registra somente tentativa. A hora da última cotação válida não é renovada por registro pendente, falha ou rejeição.
- Controle de duplicata (ID idempotente e cotação pendente equivalente), revisão humana exata e versionada, vigência manual 24h, oficial 1h. A troca de anúncio/link invalida; sem selo automático de confiança da loja.
- A migration 003 mantém CHECK limitado a windows/termux/other. A 004 é aditiva (browser_manual_checks e triggers), a executar apenas no Preview depois de backup e autorização explícita. Pré-requisitos: ERP price review existente, 003. A ausência de 004 deixa a interface indisponível sem gravar. Nenhuma migration de produção está preparada/aplicada neste commit.
- Ação legada confirm_price existente não é usada pela nova interface; não altera seu comportamento. Não há acesso automático ao Mercado Livre nesta funcionalidade.
- Antes de qualquer deploy: verificar branch e commit; backup D1 Preview; executar 004 no Preview; executar staged deploy aprovado; conferir três cards reais sem publicar nada. Nunca aplicar este roteiro em produção sem autorização.
- Teste Node: `node --test tests/integration.test.js tests/*.test.mjs`.
- Teste visual offline: `node tests/browser-manual.browser.mjs` com Playwright e Chromium; ou fornecer PLAYWRIGHT_MODULE (caminho absoluto para index.mjs do playwright-core) e CHROMIUM_PATH (Edge/Chromium instalado). BROWSER_ARTIFACT_DIR opcional fora do repo. Dados fictícios; nenhum pedido remoto.
