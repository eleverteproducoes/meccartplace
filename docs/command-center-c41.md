# C4.1 — Auditoria multiagente e correções locais do Preview

**Decisão:** GO para checkpoint local; NO-GO para rollout remoto até os portões abaixo. Nenhum push, deploy, SQL remoto, `main`, Worker/D1 de produção ou publicação real. Custo R$ 0.

## Correções da auditoria

| Bloqueio | Resultado local |
|---|---|
| A1 — conferência manual em schema incompleto ou vínculo vazio | 013 instala as proteções v2 no Preview, sem reescrever 004; formulário e servidor bloqueiam schema parcial. Cotação e aprovação humana são operações separadas. Pix/indisponibilidade não vira preço regular. |
| A2 — identidade oficial e manual | 014 guarda anúncio, vendedor, catálogo, assinatura do produto, versão e referência aprovada. Mudança de anúncio, vendedor, variante ou vínculo invalida o preço e sua aprovação; reversão não ressuscita recibos anteriores. SEO independente não invalida. Histórico permanece. Monitor cru fica sem autorização comercial. Múltiplas variantes explícitas são ambíguas e bloqueadas. 1h oficial/24h manual mantidas. |
| A3 — falha silenciosa / recibos | 015 valida o schema, captura contagens por operação e aborta lote quando falta recibo, projeção ou efeito exato, inclusive IGNORE. 016 protege recibos C3 contra UPDATE/DELETE/REPLACE. Retry do outbox preserva tentativas e exige evento humano, sem reenvio automático incerto. Teste também injeta marcador IGNORE depois da leitura do schema. |
| A4 — segurança de rollout | Preflight local testa 85 objetos efetivos do schema, UUID dos bindings, Worker Preview exclusivamente scheduled, cron pausado, heartbeat estável na janela de 20 min e versão de deployment. Sem prova remota, deployment bloqueado. |

A conferência manual de revisão zero nova guarda snapshot/referência e stamp da prova; revisão zero antiga sem essa evidência deve ser reconferida. As observações antigas não são reconstruídas artificialmente. Não existe migration 017. As migrations novas 013–016 são **exclusivas de Preview**. Detalhes transacionais e operacionais: `command-center-c41-receipt-invariants.md`, `preview-deploy-p0.md`.

## Experiência visual e testes

- Fila: mensagens de motivo, atalho exato, estado 409 exige atualização e nova confirmação; ações independentes continuam disponíveis; preço pendente não altera vitrine.
- Obsidiana: link contextual conserva campanha/produto/revisão/parceiro. Estado ausente não finge aprovação; publicação manual e direta são distintas.
- 466 testes Node locais, suíte obrigatória `node --test tests/integration.test.js` separada (104 testes), SQLite em memória e sessões/rotas reais; providers, marketplace e Cloudflare simulados. Os testes incluem aprovação que vence entre snapshot e commit, duas tentativas concorrentes, rollback de lote parcial, preservação do comportamento legado.
- Navegador Chromium local com API simulada: regressão final em seis suites (Fila, Central, outbox, Studio, navegação e mobile) em 360/1280 e outros tamanhos. Navegação: 26 páginas, 97 abas, 216 controles. Não é um teste físico no Android nem uma consulta aos dados reais.

## Segunda opinião dos modelos externos

Claude (Sonnet, conversa anônima), Gemini (temporária) e Muse revisaram arquitetura e exemplos sanitizados, sem acesso ao repo completo, sem segredos, sem testes remotos e sem contratação. Claude: GO local condicional, pediu proteção do marcador, teste de expiração durante aprovação e variantes; esses três pontos receberam testes. Muse: GO condicional para Preview de testes fictícios, sem envio e com consumidores pausados; NO-GO Produção. Gemini: NO-GO para implantação imediata, pediu teste da reversão manual, CAS/lease concorrente, atomicidade e bindings reais; reversão e concorrência demonstradas localmente, D1 real pendente. As opiniões não substituem a execução dos testes. O time interno implementou e executou os testes reais do checkout local.

## Portão remoto futuro (exige autorização separada)

1. Confirmar a cópia/commit local, branch e SHA remoto; verificação oficial de Pages, Preview/Produção, binding e Worker. Backup privado do D1 Preview, contagens e ponto de retorno; não copiar dados/credenciais para outro ambiente. Desativar consumidores apenas no Preview, confirmar janela estável e ausência de escrita concorrente. Congelar DDL durante a janela.
2. Revisar migrations pendentes e testar duas aplicações em cópia; conferir DDL real, schema e registros antes/depois de cada migration; nenhuma restauração de banco automática. Confirmar limites do plano gratuito, atomicidade de batch e changes() no D1 com dados fictícios. Worker antigo deve permanecer pausado; execução remota não feita nesta etapa.
3. Somente com novo aceite explícito, fazer push e deploy manual isolado do Preview pelo script; smoke autenticado/401, 409, expiração, recibos, replays/retry, 360px/1280px, verificar logs, sem credencial de envio e sem postar. Verificar produção canônica inalterada e planejar retorno do deployment anterior. Não retomar cron/Worker nem promover para Produção sem autorização própria.

Limitações: um link afiliado pode mudar externamente sem nova evidência; não prometer disponibilidade contínua, não inferir variante quando a API omite detalhes, não qualificar preço ambíguo. A integridade SQL local não prova segurança contra administrador privilegiado que altera schema ou forja INSERT direto; isso exige isolamento e controle de acesso. Atomicidade, quotas, propagação e relógios reais da Cloudflare ainda não foram exercitados. Em envio externo incerto, reconciliação humana antes de repetir.
