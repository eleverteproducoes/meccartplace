# C4.1 — Invariantes das transações de recibos (Preview)

A3: um trigger `RAISE(IGNORE)` pode suprimir um INSERT sem lançar
erro; não basta confiar no retorno de um batch nem consultar
`changes()` depois de outra escrita. Esta correção local fecha o
caminho de retry, recibos de administração e aprovação humana de
material C3. Nenhuma migration remota, deploy ou Produção modificada.

## Migrations separadas

- `015-transaction-invariants-preview.sql`: duas tabelas sem dados
  permanentes. Uma possui `CHECK(ok=1)`; outra captura a contagem
  exata da mutação imediatamente após o CAS, com ID de operação
  aleatório. A asserção condicional insere `ok=0` somente quando
  falta um efeito/recibo exigido, abortando a transação inteira.
  O marcador é limpo no mesmo batch. A validação prévia exige as
  duas definições exatas, tabelas vazias e ausência de trigger
  nas tabelas de asserção; sem isso, nenhuma escrita é iniciada.
  A ausência/alteração parcial das migrations falha fechada.
- `016-human-publication-receipt-immutability-preview.sql` exige 006
  já presente. Os recibos C3 existentes ficam intocados e recebem
  proteção contra UPDATE, DELETE e INSERT OR REPLACE.
  Não preenche histórico antigo sem decisão humana.

## Cobertura

- Retry outbox: a mudança de orçamento 4→7 e novo agendamento
  só persistem juntamente com o evento de retry exato (inclusive
  ator, estados, tentativa, timestamps, ID e fingerprint). CAS
  de uma tentativa concorrente sem linha alterada continua no-op.
- Administração: campanhas individuais e fechamento de lote,
  marca/produto e decisão ERP sales exigem todos os N recibos
  esperados, campo por campo, para N linhas alteradas. A projeção
  de histórico da seleção também deve ser inserida. Uma falha
  parcial aborta o lote completo, não apenas devolve erro após commit.
- C3: revisão de proposta, reaprovação legada, Studio e campanha
  editorial/normal exigem recibo exato na mesma transação. Quando
  há INSERT de campanha antes de UPDATE de proposta, captura-se
  cada quantidade e exige-se correspondência para impedir rascunho
  órfão se a atualização for ignorada. A fila editorial diferida
  e a aprovação legada do Studio têm guardas de efeito adicionais.
  Feedback não é inserido em decisão no-op. O hash do material
  C3 continua estável para transições legítimas reviewed→applied;
  o snapshot C1/C2 é separado e vincula estado, votos e CEO.
  As mudanças não concedem aprovação automática.

A implementação de 015 também fornece os helpers usados por outros
módulos C4.1. A tabela de asserção não substitui os gates de contexto,
evidência, sessão e versão; apenas torna uma falha de integridade
transacional explícita antes do commit.

## Testes locais

**120/120** nos testes de integração, ERP sales C1, revisão C1,
administração C4 e revisão/Studio C3. SQLite em memória, middleware
real com cookie HMAC, dados fictícios, sem provider externo nas
fixtures C3. Inclui:
- RAISE(ABORT) e RAISE(IGNORE) na inserção de recibos de proposta
  e Studio; estado e recibos anteriores preservados;
- IGNORE na projeção Studio, na projeção de histórico de marca
  e no recibo ERP sales; retry exato posterior;
- IGNORE parcial no lote de campanhas; rollback de ambos os itens;
- tentativa de mascarar a asserção com trigger; schema rejeitado;
- UPDATE/DELETE/REPLACE de recibo C3 rejeitados;
- UPDATE de proposta editorial ignorado após INSERT de campanha,
  recibo de fila diferida ignorado e INSERT de waitlist ignorado:
  sem campanha órfã, sem aprovação ou recibo indevido;
- no-op de CAS, replay, idempotência e produção legada preservada.

Testes isolados da migration completa, retry e demais superfícies
C4.1 são registrados nos respectivos módulos. Não houve ensaio
físico no D1 remoto.
