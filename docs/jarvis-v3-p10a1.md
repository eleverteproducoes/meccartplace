# Jarvis P10A.1 — claim restrita e atômica (local, OFF)

Base local: 90178ba692d69e8bf03e43d2fe82ff8ece1af156 (P10A).
Branch nova local; nenhuma ação remota; schema/migration/Worker preservados.
Esta correção substitui a limitação FIFO documentada na P10A exclusivamente para
o novo /next com ID esperado e modo piloto restrito. Não autoriza ativação.

## Contrato exato de /next

GET /api/jarvis/next?expected_task_id=<UUID canônico minúsculo>

- Bearer existente, hostname canônico, bloqueio a browser, produção e flag OFF
  continuam exigidos.
- A query tem exatamente um campo, nome literal e UUID de 36 caracteres; não
  aceita duplicidade, query extra, escape percentual, separador ou id vazio.
- Resposta 200 {"task":null} significa exclusivamente que não houve claim.
  ID inexistente, não elegível, terminal, não cabeça FIFO, já leased, ou
  qualquer tarefa processando (até lease expirado) produzem zero mudança.
- A claim pré-valida a fixture do registro esperado, depois revalida status,
  tipo/prompt/payload/rota, stamps e a posição FIFO em **um UPDATE atômico
  RETURNING**, junto ao NOT EXISTS de processamento. Não usa expire() ou
  batch de manutenção. Nunca expira outra tarefa, mesmo quando ela atrapalha
  um piloto. Um UPDATE sem correspondência escreve zero linhas. Se a fila
  mudar entre a leitura e o UPDATE, não ocorre claim errada. Índice singleton
  existente preservado. Sem migração.
- GET sem query mantém semântica histórica de FIFO/sweep apenas fora de modo
  restrito. O modo JARVIS_PILOT_RESTRICTED="1" exige um
  JARVIS_PILOT_TASK_ID de UUID canônico; só esse ID pode ser reclamado e
  somente se a fixture for exatamente J02. Query ausente 400, outro UUID 403,
  configuração inválida 503 (antes do banco). Flag ausente/"0" só permite
  legado sem ID de piloto residual; flag desconhecida ou configuração
  incompleta fecham o acesso. Não configuramos nenhuma flag remotamente.
- O transporte P10A sempre constrói o target canônico de GET a partir do
  UUID aprovado, com expected_task_id, e checa a identidade devolvida.
  A chamada histórica de fixture sem argumento usa o UUID fictício fixo,
  nunca a rota sem query. POST /complete permanece sem query. O código
  remoto e modelo seguem HARD OFF: run_remote() não pode sair para rede
  por variável, CLI ou payload.

## Testes locais

  node --test tests/jarvis-next-expected.test.mjs tests/jarvis-api.test.mjs
  & 'C:/IA/ComfyUI_windows_portable/python_embeded/python.exe' -B ./jarvis-v3/test_preview_transport_scope.py
  & 'C:/IA/ComfyUI_windows_portable/python_embeded/python.exe' -B ./jarvis-v3/test_preview_transport.py
  & 'C:/IA/ComfyUI_windows_portable/python_embeded/python.exe' -B ./jarvis-v3/test_bridge.py

Os testes do servidor atravessam o middleware/handler reais e o schema D1
original, em SQLite :memory:. Verificam snapshots completos, total_changes(),
concorrência e injeção de corrida entre SELECT e UPDATE. A suíte Python
verifica o target exato/ID, recusa de URL sem escopo/ID malformado, resposta
de outro ID, nenhuma conclusão e travas OFF. Não é teste físico de D1
Cloudflare remoto; nenhum /next real foi executado.

## Condições para portão 10B posterior

1. A revisão desta branch é local. Novo commit/deploy Preview separado
   precisa de aprovação explícita, gates e backup/inspeção cabíveis. Jarvis
   continua OFF; não publicar nem ativar 10A.1 por antecipação.
2. Antes de qualquer ativação, verificar fila vazia, cron pausado, UUID J02
   pré-aprovado e flag restrita + ID configurados exclusivamente no Preview
   antes de ligar JARVIS_ENABLED. Não acionar Worker legado. O portão atômico
   agora impede que a claim scoped lease outra tarefa ou faça expiry sweep.
3. Este patch restringe **/next**. Não altera /complete ou seu comportamento
   legado de expiração/aceitação de modelo simulado; o próximo portão deve
   revisar/limitar a conclusão para o J02 aprovado, sem sweep de outras
   linhas e sem aceitar mock como inferência, antes de habilitar o piloto
   conectado. A orquestração live segue intencionalmente não ativável.
4. Credencial exclusiva, curta e separada somente mediante aprovação; nenhum
   token agora. Pré-check térmico existente, uma inferência local guardada,
   sem retries, sem cloud, custo R$0, recibo CAS, inspeção autenticada e
   encerramento OFF. Se resultado incerto, conferir por leitura e não repetir.

O staging/preflight/deploy existente autoriza apenas as fontes/SHAs P8 revisadas. A branch P10A.1 nao e publicavel por esse portao sem revisao e autorizacao posterior, e nao foi incluída nas allowlists.
