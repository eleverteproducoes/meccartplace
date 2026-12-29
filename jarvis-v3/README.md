# Ponte local Jarvis v3 – P8 (offline)

Esta pasta pertence somente ao checkout de validação. Não contém credenciais,
banco, mídia ou worker legado. Não publicar como asset do Pages. O código
reutiliza a instalação v3 conhecida do Windows, checando caminho fixo e SHA-256
de todos os módulos validados antes da importação. Desvio de arquivo falha
fechado; nenhuma atualização automática.

**Nada conectado:** sem cliente HTTP, URL, token, D1, acesso remoto ou chamadas
a /next e /complete. Bridge.run_transport_once aceita exclusivamente
OfflineTransport em memória. O retorno público não inclui claim_token ou
prompt bruto. O recibo local é SHA-256 do payload privado exato (ordem id, claim_token, status, modelo_usado, resposta, erro; paridade com validateJarvisComplete + JSON.stringify), não uma prova
de gravação remota.

Payload: {schema:"jarvis.dry_run.v1",case:"J01"|"J02"|"TZ"|"A05"|"CLOUD"|"CLOUD_DECISION"}.
Somente os seis prompts/tipos fictícios fixos e rota local, external_confirmed
false. O bridge confere a claim inteira, transforma apenas a evidência
canônica local, usa PilotQwen e regras v3, valida o resultado, projeta a DTO
compacta e revalida lease e relógio antes de gerar o recibo. Para modelo, reserva superior a 75s cobre startup, inferência e limpeza. Uma claim por
instância, sem retry automático. UTC e avanço monotônico protegem expiração.

J01/J02 sem callback são erro MODEL_TRANSPORT_DISABLED. Fixture/mock explícito
somente para teste (model_executed:false), jamais prova de execução real nem
resultado aceitável para concluir uma tarefa remota real. Outros casos usam
regras locais; CLOUD apenas representa uma proposta hipotética, não ativa
Claude/ChatGPT ou gastos. review_ready significa pronto para revisão humana,
nunca aprovação/publicação/execução.

Adaptador real local preparado e HARD OFF: _guarded_real_infer usa
pilot._streaming_transport validado (Qwen 4B, think:false, temp0, esquema,
isolamento de processo, perfil A/B aprovado, limites e timeout). Não há CLI,
env ou payload capaz de ligar o gate. Futuro passo exige alteração de código
revisada, autorização explícita one-shot, verificação do lease, conexão
Preview autorizada com autenticação restrita e credenciais fora do código;
só então integrar transporte autenticado separado com /next /complete,
confirmar recibo no servidor e reter apenas material permitido. Sem worker
legado, cloud, autoaprovação ou publicação. Nesta fase nem esse adaptador nem
Ollama foram acionados.

Testes offline (Python 3.13 local, a partir do checkout):
```powershell
& 'C:/IA/ComfyUI_windows_portable/python_embeded/python.exe' -B ./jarvis-v3/test_bridge.py
```
