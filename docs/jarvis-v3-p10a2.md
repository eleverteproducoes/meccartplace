# Jarvis P10A.2 — candidato local, OFF

Base revisada: fab7bf09b5f525e81fdd03e96c2bf7a8ced31737.
Ramo: release/jarvis-v3-preview-p10a1.
Nenhuma autorização de push, deploy, migration, segredo, inferência ou tarefa remota
nesta fase. Produção, Worker, HUD, V2 e arquivos pinados do V3 permanecem intactos.

## Contrato restrito J02

O master JARVIS_ENABLED permanece ausente/0; não ligar a fila geral. Somente o
Preview canônico poderá aceitar um piloto explicitamente autorizado por
JARVIS_PILOT_RESTRICTED=1, JARVIS_PILOT_TASK_ID (UUID canônico) e
JARVIS_PILOT_EXPIRES_AT (13 dígitos, epoch-ms, até 15 minutos), além de
JARVIS_TOKEN exclusivo, separado de outras credenciais. JARVIS_LOCAL_DEV não
pode estar ativo. Esta configuração é uma proposta operacional futura, não foi
criada. Não renovar o prazo nem reutilizar UUID; o prazo não é uma nova coluna
persistida no banco. Requer aprovação e revisão do ambiente a cada piloto.
Master ON legado não é o piloto autorizado.

Enqueue: sessão administrativa assinada + Origin exato, explicitamente
request_id=UUID e somente o caso J02; INSERT condicionado à tabela vazia e
janela vigente na mesma instrução SQLite. Status: mesmo UUID/caso, sessão
assinada + Origin exato (GET browser comum pode omitir Origin; não exportar
cookies para contornar; usar leitura autorizada). Next: Bearer e query
expected_task_id literal, apenas tarefa pendente autorizada, sem outra linha,
UPDATE atômico com lease de 15 min, respeitando prazo piloto independente.
Complete: somente sucesso real J02, schema fechado, modelo qwen3.5:4b,
model_executed=true e revisão humana; UPDATE CAS com UUID+claim+conteúdo+lease
e janela no relógio SQLite da própria instrução. Sem expiry sweep. Retry de
conclusão idêntica é leitura 200 enquanto a janela está válida; divergência
409, sem escrita. Após prazo, acesso fechado; verificar situação somente por
leitura D1 autorizada, sem repetir. Ausência de confirmação ou falha mantém o
registro para inspeção; não concluir com mock, apagar, expirar ou reabrir
automaticamente. As rotas gerais antigas só existem quando o master é ligado
explicitamente fora do piloto.

## Transporte

preview_transport.py implementa a orquestração one-shot com precheck de
instalação/porta/memória/temperatura antes de claim e guardas originais antes
de iniciar o modelo. Uma GET /next e uma POST /complete, sem retries nem
fallback. Qwen3.5:4b, think:false, temperature:0, streaming /api/chat,
timeout de inferência 30s, HTTP 8s, perfil Windows/Job Object/watchdog pinados.
RAM livre >=6144 MiB e VRAM livre >=5120 MiB antes de iniciar, temperatura
<65C; parada >=75C, limites de memória em execução preservados. Resultado
exato J02: data_original "05/06", data_iso null, horario "08:30".
O transporte exige limpeza confirmada do runner antes de concluir. Recebe
token exclusivamente no processo com prompt oculto, nunca no código, disco ou
linha de comando. Resultado incerto após GET ou POST exige verificação somente
leitura, sem repetição. Três constantes de liberação permanecem False, inclusive
_PILOT_RELEASE_APPROVED; --live-pilot termina com código 2 antes de solicitar
credenciais. Só outro portão explícito, revisão e commit local poderá habilitar
esse caminho. Testes usam apenas fixture e não afirmam inferência física.
Fingerprint local e recibo D1 confirmam conteúdo, não são por si só prova
criptográfica da inferência: exigir telemetria/guard e revisão humana.

## Gate OFF e histórico

Não aplicar novamente a migration. SHA256 da migration instalada:
BB84FFDE530B9CE1289326C16917EF2F39BF34B003284390E02C9F55372B5C6E.
19 colunas, 3 índices explícitos, sem alteração de DDL. A branch P10A.1 tem
autorização separada como fonte Jarvis OFF; fora da lista legada.
O portão exige SHA exato, IDs/SHAs anteriores, projeto+alias/binding Preview,
Worker Preview e versão/cron preservados, 20 minutos de quietude, zero locks,
provas de configuração OFF sem segredo, resultados pré/pós consistentes.
Inspeção sozinha não autoriza publicação. Não chamar pre-migration.

Gate OFF inicial: fila zero. Encerramento separado, somente com autorização,
-ConfirmarJarvisEncerramento -JarvisTarefaEsperada <UUID>
-JarvisReciboEsperado <SHA256 local de conclusão>
-JarvisPrazoEsperado <epoch_ms expirado>.
Além das flags e identidades usuais, prova de uma única linha J02 real
concluída, attempts=1, fingerprint esperado, conteúdo e cronologia exatos.
Configuração do projeto deve estar estritamente OFF com token ausente.
Alias anterior pode estar OFF ou ser precisamente o piloto expirado aprovado,
com master OFF, metadados de UUID/prazo exatos e expiração comprovada pelos
relógios local e D1. Novo alias tem de estar estritamente OFF, sem token;
identidade de produção/Worker/schema e hash da linha não podem mudar.
Mesmo SHA somente na transição explícita de alias EXPIRED_PILOT para OFF,
com novo deployment distinto; não repetir se já OFF. Nenhuma exclusão,
restauração D1 ou atualização de histórico. Caso falho/incerto: pare, preserve
a linha, expire a janela e revise um encerramento separado sem apagar dados.

## Próximo portão (não autorizado aqui)

Aprovar SHA desta revisão local, fazer somente deployment Preview OFF com
preflight/backup conforme autorização, smoke raízes 200 e Jarvis 404.
Ativação conectada J02 é etapa distinta: confirmar como Pages aplica as
variáveis ao deployment, preparar autorização de ativação e de desligamento,
UUID e prazo separados, credencial exclusiva curta, fila vazia, revisão
humana e checagem de identidade real; não usar o wrapper OFF para publicar
configuração ativa nem ligar o master. Nunca reabrir janela vencida. Uma
tarefa e um resultado, preservar evidência, nenhuma publicação, custo R$0.
Após o prazo, revogar segredo, confirmar projeto e alias OFF e preservar único
recibo via gate de encerramento. Produção não é parte deste fluxo.

Testes locais: suite Node completa em tests, suite Python jarvis-v3, regressão
V3 instalada e HUD real com banco temporário. Nenhum teste de rede Cloudflare
real, HTTPS/TLS físico ou inferência/gpu/credencial real nesta fase.
