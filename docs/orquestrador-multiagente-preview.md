# Laboratório multiagente · Piloto 1

Base integrada à versão Preview Obsidiana ac994b5 (branch isolada feature/multiagent-preview). Sem migrations, cron, D1 ou alteração da produção. O módulo não toca em agentes Gemini existentes, aprovações, catálogo, preços nem publicações.

O coordenador prepara três tarefas independentes (GPT estratégia, Muse pesquisa pública, Qwen análise). Claude recebe todos os resultados somente depois, para auditoria. O supervisor humano classifica a rodada como útil ou refazer; isso nunca libera uma publicação.

## Operar
1. Em Preview, depois de eventual deploy autorizado, abra /admin/equipe#multiagent-pilot. Selecione o briefing público e inicie a rodada.
2. Abra cada tarefa e copie para a interface autorizada do modelo correspondente. Utilize GPT, Claude e Muse nas sessões já disponíveis, sem comprar créditos. Traga a resposta e registre; resultado declarado manualmente não é identidade autenticada. O módulo não usa nem armazena segredos.
3. Qwen local opcional: exporte o JSON, com Ollama em execução e modelo instalado. No PowerShell, na raiz do checkout, execute:
   `node scripts\multiagent-qwen.mjs "$HOME\Downloads\rodada.json" "$HOME\Downloads\rodada-qwen.json" qwen3.5:4b`
   Para listar os modelos já instalados, use `ollama list`. Se o nome for diferente, use o nome local exato. O script só acessa 127.0.0.1:11434, não baixa nada, solicita CPU sem GPU e grava outro arquivo. Importe a saída antes de avançar. Não execute durante jogos.
4. Quando as três primeiras entregas forem recebidas, abra a auditoria Claude. Registre a resposta, dê uma nota opcional de utilidade e revise a rodada. Exporte o JSON antes de fechar a aba.
5. Julgue cobertura, evidências, divergências, utilidade e tempo de ida e volta. Nenhuma métrica é inferida da ausência de dados.

## Limites honestos
O piloto é semiautomático para o teto de R$ 0: não chama APIs pagas. ChatGPT Plus não inclui consumo API padrão; Claude Code exige plano elegível/Console; Muse Model API é cobrada por uso. Não automatizamos login nem contornamos cotas. Qwen só executa localmente se instalado e operacional. O export/import é local e não prova que um modelo externo realmente gerou a resposta, pois conteúdo importado é não confiável. Tudo é texto, não executável. Não inclua dados sensíveis, segredos ou código privado nos prompts. O navegador não salva no D1 e a sessão em memória precisa ser exportada para persistir.

Validação: `node --test tests/integration.test.js`. Os testes usam entregas fictícias separadas da operação real.

## Aprendizado do piloto real (regras 2026-12-28-v1)

O primeiro ciclo real GPT/Muse/Qwen3.5-4B/Claude encontrou problemas de unidade, eficiência, cálculo de tempo médio, atribuição, CTR, vendas, benchmark e condições do fabricante. O catálogo de dez regras fica em `assets/multiagent-pilot-rules.js`; todos os quatro prompts recebem as regras. As verificações de texto são determinísticas e conservadoras: sinalizam padrões conhecidos, não certificam fatos ou detectam todo erro possível. A auditoria Claude não é classificada como nova afirmação quando cita os erros. A revisão humana é separada e não publica. Quando houver erro objetivo, a rodada original continua disponível para auditoria e não pode receber a avaliação “útil”; registre “refazer” e faça nova rodada. Importações antigas mantêm seu histórico, sem ganhar validade pelas regras novas.

A função pura `computeMetrics` calcula segundos por reprodução, percentual da duração, cliques por visualização, CTR por impressões e compras/comissões. Exige mesmo post, janela e origem compatíveis; datas são ISO com fuso; ausência permanece nula. Atribuição de vendas exige relatório oficial declarado e link exclusivo correspondente. Essa função não consulta plataforma, D1 ou comprovantes: seu resultado é cálculo sobre entradas declaradas, não medição autenticada. O piloto não envia estatísticas privadas a outros serviços. O cálculo ficou disponível para integração posterior ao painel; não conecta nem muda a produção.

O módulo do laboratório mostra regras e alertas por agente. As sete verificações novas cobrem regras em todos prompts, bloqueio de erros conhecidos, correções sem falso alerta, histórico v1, cálculo/atribuição, ausência/denominador e omissão de links privados conhecidos dos handoffs. O texto original fica no histórico; dados ainda devem ser conferidos pelo usuário antes de colar em outro serviço. Um reteste real Qwen na nuvem pode usar o mesmo modelo 4B, enquanto o Windows está offline.
