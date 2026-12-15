import { campaignLink } from './marketing-model.js';

const labels = {mercadolivre:'Mercado Livre',magalu:'Magalu',shopee:'Shopee'};
const currency = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});
const brl = cents => currency.format((Number(cents)||0)/100);
const node = (tag,text,cls) => Object.assign(document.createElement(tag),{textContent:text,className:cls||''});
const byId = id => document.getElementById(id);

const parties = {'pendente':'pending','aprovada':'approved','estornada':'reversed','cancelada':'reversed',
  'pending':'pending','approved':'approved','reversed':'reversed'};

export function readManualRows(raw) {
  const lines = raw.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if (lines[0]?.toLowerCase().replace(/^\uFEFF/,'') === 'parceiro;etiqueta;referencia;situacao;centavos;data') lines.shift();
  if (!lines.length || lines.length>40) throw new Error('Informe de 1 a 40 linhas.');
  return lines.map((line,i)=>{
    const [partner,label,reference,kind,cents,reportedOn,...extra] = line.split(';').map(x=>x.trim());
    const status = parties[kind?.toLowerCase()];
    if (extra.length || !Object.hasOwn(labels,partner) || !label || !reference || !status ||
        !/^\d{1,9}$/.test(cents||'') || !/^\d{4}-\d{2}-\d{2}$/.test(reportedOn||'')) {
      throw new Error('Confira o formato da linha '+(i+1)+'. Use valores em centavos e os códigos dos parceiros.');
    }
    return {partner,label,reference,status,amountCents:Number(cents),reportedOn};
  });
}

if (typeof document !== 'undefined' && byId('affiliate-reconcile')) {
  const status=byId('affiliate-status'), form=byId('affiliate-map-form'), upload=byId('affiliate-import-form');
  const campaign=byId('affiliate-campaign'), panel=byId('affiliate-results');
  let busy=false;
  async function read(url,body) {
    const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
    const json=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(json.error||'Não foi possível concluir a conciliação.');
    return json;
  }
  async function load(message='') {
    const data=await read('/admin/affiliate-reconciliation');
    const metrics=await read('/admin/marketing-data?days=30').catch(()=>null);
    const perCampaign=new Map((metrics?.items||[]).map(m=>[m.id,m]));
    const selected=campaign.value;
    campaign.replaceChildren(new Option('Selecione uma campanha',''),...data.campaigns.map(c=>new Option(c.name,c.id)));
    if(data.campaigns.some(c=>c.id===selected)) campaign.value=selected;
    if(!data.mappings.length) panel.replaceChildren(node('p','Vincule uma etiqueta do parceiro a uma campanha para começar.','hint'));
    else {
      const list=node('ul',''); const shown=new Set();
      for(const m of data.mappings){
        const li=node('li',''); const c=perCampaign.get(m.campaignId);
        li.append(node('strong',m.campaignName+' · '+(labels[m.partner]||m.partner)+' · '+m.label));
        if(c&&!shown.has(m.campaignId)){
          shown.add(m.campaignId);
          const link=node('a','Abrir link com UTM'); link.href=campaignLink(location.origin,c);
          link.target='_blank'; link.rel='noopener noreferrer';
          const line=node('p',`Últimos 30 dias: ${c.views||0} visualizações e ${c.clicks||0} cliques na oferta. `);
          line.append(link); li.append(line);
        }
        li.append(node('p',`Relatório importado (todos os períodos): ${m.approvedCount||0} aprovadas (${brl(m.approvedCents)}), ${m.pendingCount||0} pendentes (${brl(m.pendingCents)}) e ${m.reversedCount||0} estornadas (${brl(m.reversedCents)}).`));
        list.append(li);
      }
      panel.replaceChildren(list);
    }
    form.querySelector('button').disabled=!data.campaigns.length;
    upload.querySelector('button').disabled=!data.mappings.length;
    status.textContent=message||'Dados carregados. Nenhuma publicação ou lançamento financeiro é feito aqui.';
  }
  const guard=fn=>async e=>{
    e.preventDefault(); if(busy)return; busy=true;
    const button=e.submitter; if(button)button.disabled=true;
    try {await fn();} catch(err){status.textContent=err.message;}
    finally {busy=false;if(button)button.disabled=false;}
  };
  form.addEventListener('submit',guard(async ()=>{
    await read('/admin/affiliate-reconciliation',{action:'link',partner:byId('affiliate-partner').value,label:byId('affiliate-label').value,campaignId:campaign.value});
    await load('Etiqueta vinculada.');
  }));
  upload.addEventListener('submit',guard(async ()=>{
    const box=byId('affiliate-rows'),rows=readManualRows(box.value);
    const result=await read('/admin/affiliate-reconciliation',{action:'import',rows});
    box.value='';
    await load(`Importação concluída: ${result.applied||0} atualizadas e ${result.ignored||0} sem alteração.`);
  }));
  byId('affiliate-refresh').addEventListener('click',()=>load().catch(e=>{status.textContent=e.message;}));
  load().catch(e=>{status.textContent=e.message;});
}
