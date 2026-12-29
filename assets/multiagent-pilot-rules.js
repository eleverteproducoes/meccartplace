// Durable, deterministic guardrails for the Preview laboratory. This module
// never approves commercial actions and does not claim to verify free text.
export const RULESET='2026-12-28-v1';
export const PILOT_RULES=Object.freeze([
 {id:'battery-unit',label:'Autonomia ≠ recarga',rule:'Para Redmi Buds 6 Play, até 7h30 é reprodução por carga; até 36h inclui recargas pelo estojo. Não são duração de recarga. Fonte: Xiaomi Brasil.'},
 {id:'battery-ratio',label:'Não inferir eficiência',rule:'36 ÷ 7,5 = 4,8 é apenas uma razão de autonomias nominais, não mede eficiência energética nem número exato de recargas.'},
 {id:'battery-conditions',label:'Condições da fonte',rule:'Se mencionar os testes de autonomia da Xiaomi, inclua até, volume de 50%, redução de ruído desligada, SBC e uso real variável. Para carga rápida, o estojo precisa ter ≥35% de bateria.'},
 {id:'watch-time',label:'Tempo médio em segundos',rule:'Tempo médio = total de segundos assistidos ÷ reproduções compatíveis (sem ×1000). Se o total estiver em ms, converta a unidade. Sem denominador válido, indisponível.'},
 {id:'click-attribution',label:'Origem de cliques',rule:'Um link compartilhado na bio não identifica o Reel. Só atribua quando houver origem exclusiva/medição direta do post, com mesma janela. Caso contrário, sem atribuição.'},
 {id:'ctr-denominator',label:'CTR e denominador',rule:'CTR por impressões = cliques atribuídos ÷ impressões compatíveis ×100. Cliques por visualização é outra métrica; não chame de CTR por impressões.'},
 {id:'orders-evidence',label:'Compras e comissões',rule:'Não presumir pixel em loja de terceiros. Compras e comissões só confirmadas pelo relatório oficial de afiliado com identificação correspondente; pendências, cancelamentos e atribuição desconhecida ficam separados.'},
 {id:'demand-evidence',label:'Demanda e benchmark',rule:'Ranking histórico, quantidade acumulada e opiniões não provam demanda atual, tendência crescente, vendas ou conversão. Não invente benchmark; cite fonte, período e limitações.'},
 {id:'experiment-control',label:'Experimento controlado',rule:'Altere apenas a abertura, mantenha conteúdo/legenda/CTA/duração comparáveis; registre alcance, horário e mesma janela de 48h. Teste nativo se houver; sem randomização, resultado exploratório. Amostra pequena/desigual é inconclusiva.'},
 {id:'human-gate',label:'Revisão humana',rule:'Não publicar, alterar catálogo, aprovar preço ou executar ordem externa. As respostas são propostas; a revisão humana continua separada.'}
]);
export const rulesPrompt=()=>PILOT_RULES.map(r=>'- '+r.label+': '+r.rule).join('\n');
const normalize=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const has=(str,re)=>re.test(str);
const add=(out,id,level,why)=>out.push({id,level,why});
export function auditDelivery(text,{role,brief=''}={}){
 const s=normalize(text), b=normalize(brief), out=[];
 // Claude intentionally quotes faulty claims in audit. Only check original
 // proposals, not their quotations inside the final auditor's commentary.
 if(!['gpt','muse','qwen'].includes(role))return out;
 const redmi=/redmi\s+buds\s+6\s+play|m2420e1/.test(s+' '+b);
 if(redmi&&has(s,/(?:7[,.]5\s*h|7\s*h\s*30|sete horas e meia)[^.!?\n]{0,120}(?:e|significa|representa)\s+(?:apenas\s+|o\s+)?(?:tempo|duracao)\s+(?:de|da)\s+recarga|(?:isso|esse)\s+e\s+apenas\s+o\s+tempo\s+de\s+recarga\s+do\s+estojo/))
   add(out,'battery-unit','block','Autonomia nominal foi confundida com tempo de recarga.');
 if(redmi&&has(s,/(?:relacao|razao|divisao)[^.!?\n]{0,130}(?:indica|mede|demonstra|representa)\s+(?:a\s+)?eficiencia energetica/)&&!has(s,/(?:nao\s+(?:indica|mede|representa)|nao\s+e\s+uma\s+medida)\s+(?:a\s+|de\s+)?eficiencia energetica/))
   add(out,'battery-ratio','block','A razão de autonomias foi tratada como eficiência energética.');
 if(redmi&&has(s,/50\s*%[^.!?\n]{0,100}\bsbc\b/)&&!has(s,/reducao de ruido\s+(?:desligada|desativada)/))
   add(out,'battery-conditions','warn','A descrição do teste Xiaomi não menciona redução de ruído desligada.');
 for(const line of s.split(/\n|\u2022/)){
  if(has(line,/tempo medio|media (?:assistid|de exibi|de visualiz)/)&&has(line,/(?:×|\*|x)\s*1[. ]?000\b/)&&!has(line,/\b(?:sem|nao|incorret[oa]|erro)\s*(?:multiplicar)?\s*(?:por)?\s*(?:×|\*|x)\s*1[. ]?000|milissegundos|\bms\b/))
    add(out,'watch-time','block','A conta está em segundos e foi multiplicada por 1000.');
  if(has(line,/cliques?[^.!?\n]{0,40}(?:link\s+da\s+bio|bio)[^.!?\n]{0,60}(?:\/|÷|\bdividid[oa]|visualizac)/)&&!has(line,/sem atribuicao|nao (?:atribu|identific)|indisponivel|link exclusivo/))
    add(out,'click-attribution','block','Cliques da bio não podem ser atribuídos ao Reel sem vínculo exclusivo.');
  if(has(line,/\bctr\b/)&&has(line,/visualizac/)&&!has(line,/nao\s+(?:e|equivale)|diferente|por impressoes/))
    add(out,'ctr-denominator','block','A resposta chama cliques por visualização de CTR sem impressões.');
  if(has(line,/compras confirmadas|vendas confirmadas/)&&has(line,/pixel/)&&!has(line,/nao (?:presum|confir|usar)|relatorio (?:oficial|de afiliad)/))
    add(out,'orders-evidence','block','Pixel presumido não confirma compras de afiliado.');
 }
 if(has(s,/comparar com benchmarks|benchmark (?:da categoria|do mercado|dos concorrentes)/)&&!has(s,/benchmark (?:nao (?:fornecido|verificado)|indisponivel)|sem benchmark|fonte do benchmark|https?:\/\//))
   add(out,'demand-evidence','warn','Benchmark proposto não tem fonte; é trabalho futuro, não medida disponível.');
 return [...new Map(out.map(x=>[x.id,x])).values()];
}
// Deterministic calculator: missing values stay null; deliberately does not
// infer source, match time windows, or payout from any model's narrative.
const nonnegInt=x=>x===null||x===undefined?null:Number.isSafeInteger(x)&&x>=0?x:NaN;
const nonnegNum=x=>x===null||x===undefined?null:typeof x==='number'&&Number.isFinite(x)&&x>=0?x:NaN;
const ratio=(a,b,m=1)=>a!==null&&b!==null&&b>0?a/b*m:null;
const safeId=x=>typeof x==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(x);
const time=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
export function computeMetrics(x={}){
 if(!safeId(x.postId)||!Number.isFinite(time(x.from))||!Number.isFinite(time(x.to))||time(x.from)>=time(x.to))throw Error('Post e janela de medição obrigatórios.');
 const duration=nonnegNum(x.durationSeconds),plays=nonnegInt(x.plays),watch=nonnegNum(x.watchSeconds),impressions=nonnegInt(x.impressions);
 const declaredClicks=nonnegInt(x.clicks?.count),declaredOrders=nonnegInt(x.affiliate?.confirmedOrders),declaredCommission=nonnegInt(x.affiliate?.paidCommissionCents);
 if([duration,plays,watch,impressions,declaredClicks,declaredOrders,declaredCommission].some(Number.isNaN)||duration===0||(plays===0&&watch>0))throw Error('Valores inválidos ou denominador incompatível.');
 const sameWindow=t=>t&&time(t.from)===time(x.from)&&time(t.to)===time(x.to)&&t.postId===x.postId;
 const direct=x.clicks?.source==='post_native'&&sameWindow(x.clicks);
 const exclusive=x.clicks?.source==='exclusive_link'&&sameWindow(x.clicks)&&safeId(x.clicks.linkId);
 const clicks=direct||exclusive?declaredClicks:null;
 const matchAffiliate=sameWindow(x.affiliate)&&x.affiliate.source==='affiliate_report'&&x.affiliate.confirmed===true&&safeId(x.affiliate.linkId)&&exclusive&&x.affiliate.linkId===x.clicks.linkId;
 const average=x.watchScope==='same_plays'?ratio(watch,plays):null;
 return {plays,averageWatchSeconds:average,averageDurationPercent:ratio(average,duration,100),attributedClicks:clicks,clicksPer100Views:ratio(clicks,plays,100),ctrByImpressionsPercent:ratio(clicks,impressions,100),confirmedOrders:matchAffiliate?declaredOrders:null,paidCommissionCents:matchAffiliate?declaredCommission:null,unattributedClicks:clicks===null?declaredClicks:null,note:'Cálculo sobre entradas declaradas; não é verificação do provedor. Zero confirmado é diferente de indisponível.'};
}
