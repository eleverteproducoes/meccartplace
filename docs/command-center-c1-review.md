# C1 — Revisão exata por sessão, somente Preview

Base local P3. Não há migração adicional, push, deploy, alteração de produção,
Worker ou D1 remoto. As mudanças abaixo endurecem as decisões já existentes:
não criam um caminho de aprovação novo nem confundem confirmação com publicação.

## Identidade e estado

- O middleware administrativo autenticado emite um grant opaco de decisão
  humana, ligado ao Request, método/rota, sessão válida, prazo e D1. O handler
  obtém o ator por `humanDecisionActorFor`, nunca por valor enviado no corpo,
  Basic ou chave de coletor. Origem/JSON inválidos são recusados antes da escrita.
- `reviewFingerprint` continua sendo o hash da identidade do conteúdo usado
  para deduplicar ocorrências. `reviewDecisionVersion` é um hash SHA-256 separado
  de ID, criação, estado, tipo, título, payload, votos, autor, detalhe e parecer/
  apoio do CEO. O GET detalhado expõe a versão calculada dos dados atuais,
  sem alterar as regras de agrupamento de propostas. A Central continua uma
  visão de leitura; ao abrir detalhes recebe-se este segundo token.
- POST Preview exige ambos os hashes, o ID representativo exato, estado
  elegível e sessão válida. Proposta não indexada, conteúdo/estado/votos
  alterados, substituta diferente, registro decidido ou tentativa repetida
  retorna 409. A autorização V4 individual e revisão de vitrine permanecem
  necessárias para aplicar catálogo/SEO.
- A camada SQL revalida o snapshot (com CEO/votos), inclusive nos caminhos
  de campanha, rascunho editorial, guia, texto/SEO e resposta social, sem
  abrir aprovação automática. O bloqueio de duplicatas por chave de conteúdo
  é mantido. Áreas independentes de preço não passam a depender da coleta.
- Arquivamento verifica dois registros e duas versões de estado; o ator salvo
  em `review_version_archive.archived_by` é a sessão validada. Retirada
  conserva propostas e votos (inclusive ocorrências idênticas), e replay
  é recusado. DELETE no Preview é propositalmente bloqueado: use Retirar ou
  Arquivar para preservar o histórico. Registro de envio manual de resposta
  requer estado reviewed, versão exata e sessão; não envia nada externamente.
- No painel, os botões da revisão são liberados somente quando os dois hashes
  estão disponíveis. É preciso confirmação explícita de aprovação/recusa;
  a mensagem informa se o efeito legado aplica/vitrine no Preview. A UI envia
  o estado da versão realmente exibida e não troca silenciosamente o registro.

## Limites e próximos portões

Fingerprint e versão de estado não são recibos duráveis de autorização. C4
ainda deverá registrar uniformemente ator, timestamp, efeito, versão e destino.
C2/C3 ainda deverão separar publicação/rascunho e impedir os caminhos automáticos
legados; suas regras não foram modificadas aqui. O compare-and-set tutela o
snapshot exato, não garante detecção de todas as alterações externas anteriores
com conteúdo revertido exatamente ao mesmo estado. Produção mantém o contrato
anterior. Nenhum dado real foi usado nos testes.

## Testes

- `node --test tests/command-center-c1-review.test.mjs`: login real do middleware
  em SQLite local, Basic e ator forjado, origem, troca de ID/hash, ausência de
  versão/index, mudança de conteúdo e votos (mesmo fingerprint de conteúdo),
  replay, concorrência, registro de envio só com token do estado reviewed,
  arquivamento com substituta alterada, retirada e DELETE bloqueado.
- Integração e regressões P3 usam login real para as mutações Preview afetadas.
- Chromium local: revisão exata (360/1280px), retirada (390/1280px) e arquivo
  (375px), com requisições interceptadas. Os dois testes legados multifluxo
  têm a opção explícita `C1_REVIEW_ONLY=1` para exercitar só a alteração de C1.
  A execução integral anterior falhou antes desse trecho, em seletores antigos
  do editor/Home que já mudaram em P0–P3; não é apresentada como uma regressão
  integral aprovada. As checagens originais continuam ativas sem a opção.
