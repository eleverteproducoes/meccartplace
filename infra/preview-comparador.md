# Validação do comparador agendado no Preview

A sincronização local de teste só aceita o endereço oficial do Preview. O comparador
agendado não depende dela, dado que as referências do produto já estejam cadastradas.
O painel administrativo exibe candidatos à revisão, não aprova nem publica nenhum deles.

- Worker: `meccartplace-automation-preview`; banco: `meccartplace-preview`.
- O cron dispara a cada 5 minutos; a auditoria aplica seus próprios limites,
  incluindo um intervalo mínimo por referência e até três referências por rodada.
- Só compara lojas com GTIN idêntico e forma de pagamento explícita idêntica (Pix
  ou boleto). Compara o preço sem frete. Não deduz pagamento pelo preço ou pelo
  conjunto de formas que a loja aceita.
- Sem duas lojas comparáveis, mostra histórico observado do mesmo link, quando
  disponível, ou “Dados insuficientes”. Uma oferta vencida ou cuja última
  conferência falhou não entra na recomendação. Revisão humana permanece obrigatória.
- O Gemini não é chamado por esse fluxo de comparação. Ele pode explicar os
  registros, sem alterar os preços nem aprovar publicações.

## Aceite no ambiente implantado (somente leitura)

1. Confirme a revisão implantada no Worker Preview e no Pages Preview.
2. Com o coletor local parado, deixe ocorrer uma rodada agendada elegível e anote
   a hora UTC de início do teste. Não clique em “Coletar agora” durante o teste.
3. No console do D1 **meccartplace-preview**, confirme uma observação posterior
   ao início do teste e compatível com a conferência atual:

```sql
SELECT q.product_id, q.provider, q.amount, q.reference_url, q.payment,
       datetime(q.checked_at / 1000, 'unixepoch') AS observado_utc
FROM offer_cloud_comparisons q
JOIN offer_reference_checks c ON c.product_id = q.product_id
 AND c.reference_url = q.reference_url AND c.checked_at = q.checked_at
WHERE c.result IN ('available','changed')
ORDER BY q.checked_at DESC
LIMIT 12;
```

4. Em `/admin/ofertas` do Pages Preview, confira os produtos cadastrados e
   compare fonte, horário, preço e motivo com o banco. Se não houver observação
   elegível, confira os logs do agente Lucas e os resultados da última auditoria.
   Não trate um deploy bem-sucedido como prova de coleta real.
