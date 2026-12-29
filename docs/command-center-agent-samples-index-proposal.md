# P2 — proposta de índice do resumo executivo (não aplicada)

Escopo: exclusivamente avaliar a consulta de 30 dias sobre `agent_samples` de
`functions/admin/operator-data.js`. Nenhuma migration ou DDL no GET.

```sql
-- PROPOSTA; executar somente após autorização e análise de espaço/escritas em Preview.
CREATE INDEX IF NOT EXISTS agent_samples_overview_time
ON agent_samples(created_at DESC, agent_id, status, rating);
```

O índice atual `agent_sample_time(agent_id, created_at DESC)` é adequado para
consultas por agente, porém a visão geral filtra todas as execuções por data,
incluindo agentes históricos. Restringir por agente para forçar aquele índice
mudaria a métrica; não foi feito.

Fixture SQLite local, 100.000 linhas sintéticas em nove agentes, intervalo de
30 dias, 30 execuções por configuração, mediana:
- antes: `SCAN agent_samples` (e B-tree temporária para COUNT(DISTINCT)),
  aproximadamente 3,00 ms;
- depois: `SEARCH agent_samples USING COVERING INDEX agent_samples_overview_time
  (created_at>?)`, aproximadamente 0,41 ms;
- resultado idêntico nos dois planos: 4.321 execuções, 2.160 OK, 2.880
  avaliações, 2.880 úteis, 9 agentes.

O índice introduz manutenção a cada INSERT/UPDATE de amostra. Os tempos são da
fixture, **não** são latência nem número de linhas lidas comprovado no D1.
Após aprovação separada, conferir plano e métricas D1 no Preview antes/depois,
além de espaço e custo de escrita. Não aplicar em produção nesta fase.
