# Jarvis P10A — transporte Preview candidato (local, OFF)

**Base aprovada:** 528a510ce81c06448b30c115688d47341c0258f2. Branch local separada.
Nenhum push, deploy, alteração remota, token real, chamada D1/Worker, Ollama,
GPU, aprovação/publicação ou uso de nuvem. Os arquivos e testes P8 permanecem
intactos. P10A não é um worker operacional.

## O que está pronto

- Novo preview_transport.py, separado de bridge.py P8. CLI aceita somente
  --mock-demo para uma demonstração fictícia J02, com ordem GET /next e POST
  /complete simulada inteiramente em memória. Nenhuma credencial real é pedida.
- Contrato HTTP candidato usa somente https://feature-control-theme.meccartplace.pages.dev
  exatamente, sem aceitar outras origens, consultas, redirecionamentos, proxy
  de ambiente, porta customizada, cookies, fallback ou caminhos arbitrários.
  Bearer estrito, corpo/JSON limitados, tempo máximo de troca de 8 s e nenhuma
  repetição. A futura primitiva HTTPS direta verifica TLS e foi desenhada para
  subprocesso com prazo de 8 s (inclusive DNS e leitura); **não foi
  fisicamente testada na rede nesta fase**. A entrada privada do subprocesso
  e a camada pai têm trava de código independente do ambiente/CLI.
- Uma sessão consome no máximo uma claim e uma tentativa de conclusão, mesmo
  após erro, timeout ou fila vazia. Só aceita o UUID J02 previamente escolhido,
  com tipo/prompt/payload exatos, rota local, external_confirmed=false e lease
  válidos. Reserva inicial de 103 s: 75 s para modelo/limpeza, 8 s HTTP, 20 s
  margem. Revalida relógio/lease antes de concluir e após receber recibo.
- O mock percorre o Bridge/PilotQwen P8 com resposta sintética explicitamente
  model_executed=false. Confirma CAS no contrato público real do servidor
  {ok:true,task:...}, sem claim_token/actor/fingerprint no recibo. Hash local
  calculado do corpo exato da conclusão; não é recibo criptográfico remoto.
  O teste também confere J02 com o validador JS real e seu SHA-256. Nenhum mock pode ser enviado pela futura conclusão live (exige label real e
  model_executed=true, resultado J02 estrito). Erro de inferência não conclui
  remotamente nesta fase; resultado mostra somente códigos seguros.
- P8 conserva o guard de streaming, RAM ≥ 6144 MiB, VRAM ≥ 5120 MiB, início
  GPU < 65°C, interrupção >= 75°C, perfil Windows validado, Job Object, Qwen
  qwen3.5:4b, think:false e temperature:0. A futura ligação ao transporte
  real requer revisão de código; nenhum valor de entrada pode acioná-la.
- Sem token, prompt bruto, corpo remoto nem stack trace em saída normal.
  A demonstração não usa segredo real. Uma credencial futura deve ser entregue
  por entrada oculta em sessão autorizada, nunca no Git, argumento ou log.

## Verificação local

No checkout P10A, em PowerShell:
    & 'C:/IA/ComfyUI_windows_portable/python_embeded/python.exe' -B ./jarvis-v3/preview_transport.py --mock-demo
    & 'C:/IA/ComfyUI_windows_portable/python_embeded/python.exe' -B ./jarvis-v3/test_preview_transport.py
    & 'C:/IA/ComfyUI_windows_portable/python_embeded/python.exe' -B ./jarvis-v3/test_bridge.py

Sem --mock-demo o comando retorna 2 e REAL_NETWORK_DISABLED. A demonstração
retorna simulado, review_ready=true e simulated_completion_verified=true;
isso significa análise fictícia validada, não autorização humana.

## Portão 10B — impedimentos antes de qualquer claim real

1. O servidor P8 /next é FIFO mutante e não aceita ID. Verificar o ID após
   receber a claim **não evita que uma tarefa errada tenha sido marcada
   processando** se alguém enfileirar concomitantemente. Para garantir uma
   única J02, é necessário um portão atômico de claim no servidor restrito ao
   UUID/case aprovado, ou uma garantia forte de fila exclusiva/controle
   concorrente revisada. Uma consulta de fila vazia isolada não garante isso.
   Não ligar o Preview nem chamar /next antes de resolver esse ponto.
2. Revisar a fase 10A, os testes e o transporte live separado. P8 admite
   label simulated:fixture... no servidor por desenho do dry-run; o piloto
   conectado deve bloquear isso no cliente e, idealmente, no modo de piloto
   do servidor. O servidor guarda completion_fingerprint, mas retorna só
   tarefa pública; não atesta execução física. Recibo real e fingerprint
   gravado devem ser verificados em leitura autorizada depois.
3. Aprovar explicitamente o portão, o UUID J02, máximo de uma tarefa, a criação
   de uma credencial exclusiva Preview de curta duração (sem dependência
   de nuvem/tokens pagos) e o plano de encerramento. Não reutilizar token
   temporário de leitura Cloudflare ou Worker legado.
4. Revalidar deployment/bindings/flag OFF/fila vazia/cron pausado/produção
   preservada. Apenas após aprovação do código e controlo atômico, preparar
   a configuração Preview, sem credencial de produção. Requer novo portão
   e revisão; P10A permanece imutavelmente OFF.
5. Teste único com pre-check térmico, execução real guardada, validação JSON,
   lease, CAS e comprovante público. Nenhuma repetição automática ou fallback.
   Qualquer falha/timeout pode significar resultado remoto incerto: suspender,
   conferir por leitura, não repetir. Encerrar com flag OFF e revogar a
   credencial conforme autorização, confirmar produção intacta.

O ponto de entrada run_remote() deliberadamente falha fechado nesta fase: nao ha orquestracao de transporte ao vivo. A primitiva HTTPS e apenas minuta isolada. O Portao 10B exige primeiro o seletor atomico/garantia de exclusividade revisado e uma autorizacao separada do commit e deploy Preview.
