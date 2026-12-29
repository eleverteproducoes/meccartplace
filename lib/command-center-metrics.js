// P2 read model. No schema changes, provider calls, inferred orders or write paths.
// Existing traffic/source contracts are grouped in one query so the KPI and
// series reconcile without reading the same window twice.
import { networks } from '../assets/social-metric-model.js';
import { normalizeSnapshot } from './social-metrics.js';
import { trafficSources } from '../assets/traffic-source.js';
import { missingSourceStorage } from './traffic-source.js';
import { MAX_CENTS, today } from '../assets/finance-model.js';

const DAY=86400000, MINUTE=60000;
const socialLimit=150;
export const commandMetricsVersion=1;
const socialSource='Meta Business Suite · relatórios de Facebook e Instagram da MECCARTPLACE';
const brandNetworks=Object.freeze(['facebook','instagram']);
const trafficSource='D1 · cliques de saída registrados (traffic / traffic_by_source)';
const financeSource='Financeiro · lançamentos com status recebido';
const orderSource='Relatório oficial de pedidos de afiliado';
const types={views:['count',socialSource],attributedClicks:['count',trafficSource],purchases:['count',orderSource],commissionReceived:['cents',financeSource]};
const count=value=>Number.isSafeInteger(value)&&value>=0;
const dayKey=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const dayShift=(s,days)=>new Date(Date.parse(s+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);
function metric(type,fields={}){
 const [unit,source]=types[type];
 return {state:'unavailable',value:null,unit,source,from:null,to:null,observedAt:null,coverage:'Não verificada',note:'Dados indisponíveis.',...fields};
}
function series(fields={}){return {...metric('attributedClicks'),source:trafficSource,points:[],...fields};}
function rowsOrThrow(result){if(!Array.isArray(result?.results)||result.success===false)throw Error('Resultado de leitura inválido');return result.results;}

async function readViews(db,now){
 const asOf=today(new Date(now));
 // Only the newest windows are needed. A 151st row is a signal that this read
 // is bounded; we never claim complete coverage of older reports.
 const rows=rowsOrThrow(await db.prepare(`SELECT network,period_start,period_end,captured,recorded_at,metrics_json,source,fingerprint
  FROM social_metric_snapshots WHERE network IN (?,?) AND period_end<=? ORDER BY period_end DESC,captured DESC,recorded_at DESC,fingerprint DESC LIMIT ?`).bind(...brandNetworks,asOf,socialLimit+1).all());
 const groups=new Map();
 let invalid=0;
 for(const r of rows.slice(0,socialLimit)){
  if(!brandNetworks.includes(r.network)||!dayKey(r.period_start)||!dayKey(r.period_end)||!dayKey(r.captured)||r.period_start>r.period_end||r.period_end>r.captured||r.captured>asOf||
   (Date.parse(r.period_end)-Date.parse(r.period_start))/DAY>366||!Number.isSafeInteger(r.recorded_at)||r.recorded_at<=0||r.recorded_at>now){invalid++;continue;}
  const key=r.period_end+'|'+r.period_start;
  if(!groups.has(key))groups.set(key,{from:r.period_start,to:r.period_end,reports:new Map()});
  const reports=groups.get(key).reports;
  let view=null;
  try {
   if(r.source===networks[r.network].source){
    const s=normalizeSnapshot({network:r.network,start:r.period_start,end:r.period_end,captured:r.captured,metrics:JSON.parse(r.metrics_json)},now);
    if(s&&count(s.metrics.views))view=s.metrics.views;
   }
  }catch{/* Malformed snapshot cannot be interpreted or backfilled. */}
  const previous=reports.get(r.network);
  if(!previous||r.captured>previous.captured||r.captured===previous.captured&&r.recorded_at>previous.recordedAt){
   reports.set(r.network,{captured:r.captured,recordedAt:r.recorded_at,view});
  }else if(r.captured===previous.captured&&r.recorded_at===previous.recordedAt&&view!==previous.view){
   // Two conflicting observations at the same timestamp are not a known count.
   previous.view=null;
  }
 }
 const chosen=[...groups.values()].sort((a,b)=>b.to.localeCompare(a.to)||b.reports.size-a.reports.size||a.from.localeCompare(b.from))[0];
 if(!chosen)return metric('views',{coverage:'0/2 redes com relatório válido nesta leitura',note:'Importe os relatórios oficiais das redes. Não há janela válida registrada; ausência não significa zero.'});
 const used=[...chosen.reports.entries()].filter(([,r])=>r.view!==null);
 const coverage=used.length+'/'+brandNetworks.length+' redes com visualizações na mesma janela'+(used.length<brandNetworks.length?' · total parcial':'')+(rows.length>socialLimit?' · consulta limitada aos 150 relatórios recentes':'')+(invalid?' · registros inválidos omitidos':'');
 const scope={from:chosen.from,to:chosen.to,coverage};
 if(!used.length)return metric('views',{...scope,note:'A janela mais recente não tem visualizações válidas registradas. Campos ausentes não são zero.'});
 const value=used.reduce((total,[,r])=>total+r.view,0);
 if(!count(value))return metric('views',{...scope,state:'blocked',note:'O total da janela não é um número válido.'});
 // These reports supply capture dates, not provider timestamps. Use the real
 // earliest internal recorded_at among the chosen rows; never fabricate the
 // provider's capture time. A window ending 3 calendar days ago is stale.
 const captured=used.map(([,r])=>r.captured).sort()[0];
 const observedAt=Math.min(...used.map(([,r])=>r.recordedAt));
 const old=Date.parse(asOf+'T00:00:00Z')-Date.parse(chosen.to+'T00:00:00Z')>=3*DAY;
 return metric('views',{...scope,state:old?'stale':'ok',value,observedAt,note:'Visualizações em '+used.map(([id])=>networks[id].name).join(', ')+'. Somente Facebook/Instagram da MECCARTPLACE. Canais e perfis distintos são excluídos. Cada rede pode medir visualizações de forma diferente; total não representa pessoas únicas, nem tráfego/compras atribuídos. Captura mais antiga entre os valores: '+captured+' (data, sem hora). O horário informado é o registro interno mais antigo entre os valores, não uma atualização do provedor.'+(old?' Janela encerrada há pelo menos 3 dias; informe novo relatório.':'')});
}

async function readTraffic(db,now){
 const end=Math.floor(now/MINUTE),start=end-7*1440+1;
 const scope={from:new Date(start*MINUTE).toISOString(),to:new Date(now).toISOString()};
 // Same window and source allowlist as sourceSummary/sourceCharts. Each table
 // is scanned once (bounded by its leading-minute primary-key range). No site
 // joins or repeated scans for chart vs headline; source hints aren't sales.
 const day="date(minute*60-10800,'unixepoch')";
 const placeholders=trafficSources.map(()=>'?').join(',');
 let rows;
 try{
  rows=rowsOrThrow(await db.prepare(`SELECT ${day} AS day,SUM(total) AS n,0 AS attributed,
   SUM(CASE WHEN typeof(total)<>'integer' OR total<0 THEN 1 ELSE 0 END) AS invalid
   FROM traffic WHERE minute BETWEEN ? AND ? AND event<>'view' GROUP BY day
   UNION ALL
   SELECT ${day} AS day,0 AS n,SUM(total) AS attributed,
   SUM(CASE WHEN typeof(total)<>'integer' OR total<0 THEN 1 ELSE 0 END) AS invalid
   FROM traffic_by_source WHERE minute BETWEEN ? AND ? AND event<>'view' AND src IN (${placeholders}) GROUP BY day`).bind(start,end,start,end,...trafficSources).all());
 }catch(error){
  const note=missingSourceStorage(error)?'A atribuição não está disponível: migração de origem pendente. Não é zero.':'Não foi possível ler cliques e origens nesta janela. Não é zero.';
  return {clicks:metric('attributedClicks',{...scope,note}),trend:series({...scope,note})};
 }
 const byDay=new Map();
 const first=today(new Date(start*MINUTE)),last=today(new Date(now));
 const unavailable=()=>({clicks:metric('attributedClicks',{...scope,state:'blocked',note:'Totais de tráfego e origens inconsistentes; não exibidos.'}),trend:series({...scope,state:'blocked',note:'Série indisponível por inconsistência entre totais e origem.'})});
 for(const row of rows){
  if(!dayKey(row.day)||row.day<first||row.day>last||!count(row.n)||!count(row.attributed)||row.invalid!==0)return unavailable();
  const p=byDay.get(row.day)||{day:row.day,clicks:0,attributed:0};
  p.clicks+=row.n;p.attributed+=row.attributed;
  if(!count(p.clicks)||!count(p.attributed))return unavailable();
  byDay.set(row.day,p);
 }
 const points=[];
 for(let date=first;date<=last;date=dayShift(date,1))points.push(byDay.get(date)||{day:date,clicks:0,attributed:0});
 if(points.some(x=>x.attributed>x.clicks))return unavailable();
 const total=points.reduce((n,x)=>n+x.clicks,0),attributed=points.reduce((n,x)=>n+x.attributed,0);
 if(!count(total)||!count(attributed)||attributed>total)return unavailable();
 const coverage=attributed+' de '+total+' cliques com src registrado; '+(total-attributed)+' sem src. Apenas eventos gravados.';
 const hint='Origem src registrada é um indício de canal/rota (inclui direto), não atribuição de post, compra ou pessoa única. Zero significa nenhum evento registrado nesta consulta, não comprova ausência de visitantes.';
 return {clicks:metric('attributedClicks',{...scope,state:'ok',value:attributed,observedAt:now,coverage,note:hint}),trend:series({...scope,state:'ok',value:total,observedAt:now,coverage,points,note:'Cliques de saída por dia, horário de Brasília; primeiro e último dias podem ser parciais. '+hint})};
}

async function readCommission(db,now){
 const to=today(new Date(now)),from=dayShift(to,-6),scope={from,to};
 const row=await db.prepare(`SELECT COUNT(*) AS n,SUM(amount) AS amount,
  SUM(CASE WHEN typeof(amount)<>'integer' OR amount<1 OR amount>? OR length(cash_date)<>10 OR date(cash_date) IS NULL OR date(cash_date)<>cash_date OR event_date>cash_date THEN 1 ELSE 0 END) AS invalid
  FROM finance_entries WHERE kind='commission' AND status='received' AND cash_date BETWEEN ? AND ?`).bind(MAX_CENTS,from,to).first();
 if(!count(row?.n))return metric('commissionReceived',{...scope,note:'Não foi possível verificar os recebimentos registrados.'});
 if(row.n===0)return metric('commissionReceived',{...scope,coverage:'Nenhum recebimento registrado nesta janela',note:'Nenhum lançamento de comissão recebida encontrado nestes 7 dias de calendário (Brasília). Sem registro não significa R$ 0.'});
 if(row.invalid!==0||!count(row.amount)||row.amount===0)return metric('commissionReceived',{...scope,state:'blocked',note:'Há lançamentos inválidos ou inconsistentes; o total não é exibido.'});
 return metric('commissionReceived',{...scope,state:'ok',value:row.amount,observedAt:now,coverage:row.n+' lançamento(s) recebido(s) no financeiro',note:'Soma em centavos por data de caixa, nos últimos 7 dias de calendário (Brasília, incluindo hoje). Não inclui pendentes, estimadas, aprovadas ainda não recebidas ou despesas. Registros internos; não é extrato confirmado em tempo real nem volume de vendas.'});
}

export async function readCommandCenterMetrics(db,now=Date.now()){
 if(!db||!Number.isSafeInteger(now)||now<=0)throw Error('Leitura indisponível');
 // Isolate every source: a failure must never replace a numeric value with zero
 // or prevent reporting another already available source.
 const [social,traffic,finance]=await Promise.allSettled([readViews(db,now),readTraffic(db,now),readCommission(db,now)]);
 const trafficData=traffic.status==='fulfilled'?traffic.value:{clicks:metric('attributedClicks'),trend:series()};
 return {version:commandMetricsVersion,observedAt:now,metrics:{
  views:social.status==='fulfilled'?social.value:metric('views',{note:'Relatórios sociais indisponíveis. Sem dado verificado não há valor a exibir.'}),
  attributedClicks:trafficData.clicks,
  // The repository stores affiliate commission rows (partner + hashed reference
  // + label + financial status), not a verified distinct order ID/unit. A count
  // of those rows must never be re-labelled as purchases.
  purchases:metric('purchases',{coverage:'Unidade de compra ainda não comprovada',note:'Os relatórios atuais registram comissões e referências financeiras, não pedidos únicos validados. Compras indisponíveis até obter relatório oficial com unidade e período verificáveis.'}),
  commissionReceived:finance.status==='fulfilled'?finance.value:metric('commissionReceived',{note:'Financeiro indisponível. Não foi possível verificar registros recebidos.'}),
 },trend:trafficData.trend};
}
