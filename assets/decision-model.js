export const agentNames = {
  owner: 'Administração', researcher: 'Lívia', copywriter: 'Maya', siteeditor: 'Sofia',
  analyst: 'Rafaela', producthunter: 'Caio', priceintel: 'Lucas', publisher: 'Beatriz',
  partnerhunter: 'Gabriel', council: 'Conselho', ceo: 'CEO',
};

export const impactNames = {
  catalog: 'Vitrine & Catálogo', media: 'Fotos & Mídias', price: 'Preços & Estoque',
  seo: 'SEO & Textos', marketing: 'Marketing & Criativos', audit: 'Auditoria Geral',
};

export const decisionAreas={
 product:'Produto e imagens',marketing:'Marketing',social:'Respostas em redes',price:'Preços e estoque',
 site:'Site e SEO',operation:'Operação e Conselho',
};
export function decisionArea(item){
 if(['update_image','add_gallery_images','create_product'].includes(item.kind))return 'product';
 if(item.kind==='update_product')return decisionImpact(item)==='price'?'price':'product';
 if(['organic_editorial','campaign_draft','social_creative'].includes(item.kind))return 'marketing';
 if(item.kind==='social_reply')return 'social';
 if(['seo_guide','update_seo'].includes(item.kind))return 'site';
 if(item.kind==='council_decision')return 'operation';
 return 'operation';
}

export const decisionNames = {
  update_image: 'Foto principal', add_gallery_images: 'Galeria', create_product: 'Novo produto',
  seo_guide: 'Guia SEO', update_seo: 'SEO global', update_product: 'Edição de produto',
  organic_editorial: 'Recomendação editorial', campaign_draft: 'Rascunho de campanha', social_reply: 'Resposta de Instagram',
  social_creative: 'Story e Reel da Maya', council_decision: 'Deliberação estratégica',
};

export const catalogChangeKinds = ['update_image', 'add_gallery_images', 'create_product', 'update_seo', 'update_product'];

export function decisionImpact(item) {
  if (['update_image', 'add_gallery_images'].includes(item.kind)) return 'media';
  if (['update_seo', 'seo_guide'].includes(item.kind)) return 'seo';
  if (item.kind === 'update_product') {
    if ((item.payload?.changes || item.payload?.product)?.price !== undefined) return 'price';
    return 'catalog';
  }
  if (item.kind === 'create_product') return 'catalog';
  if (['campaign_draft', 'social_reply', 'social_creative','organic_editorial'].includes(item.kind)) return 'marketing';

  if (item.payload?.fullAudit || /auditoria completa da operação/i.test(item.topic || '')) return 'audit';
  const subject = item.payload?.topic || item.topic || '';
  if (/\bfotos?\b|imagens|mídias?|galeria/i.test(subject)) return 'media';
  if (/\bpreços?\b|estoque|disponibilidade|auditoria completa de links/i.test(subject)) return 'price';
  if (/\bseo\b|textos?|descriç|palavras.chave/i.test(subject)) return 'seo';
  if (/campanh|reels?|story|criativ|instagram|facebook/i.test(subject)) return 'marketing';
  if (/catálogo|produtos?|vitrine/i.test(subject)) return 'catalog';
  return 'audit';
}

export function decisionResult(item) {
  if (item.status === 'applied' && (catalogChangeKinds.includes(item.kind) || item.kind === 'seo_guide'))
    return { group: 'applied', label: 'Aplicada no site' };
  if (item.kind === 'council_decision')
    return { group: 'debate', label: { vetoed: 'Debate vetado pelo CEO', rejected: 'Debate sem maioria' }[item.status] || 'Apenas debate' };
  if (item.status === 'applied' && ['campaign_draft','organic_editorial'].includes(item.kind))
    return { group: 'draft', label: 'Rascunho de campanha criado' };
  if (item.status === 'voting') return { group: 'voting', label: 'Em votação' };
  if (item.status === 'executive_review') return { group: 'voting', label: 'Aguarda decisão do CEO' };
  if(item.status==='reviewed'&&item.detail==='Conteúdo aprovado; aguardando aplicação explícita.'&&(catalogChangeKinds.includes(item.kind)||item.kind==='seo_guide'))
    return {group:'review',label:'Aprovada · aguarda aplicação no site'};
  if (item.status === 'reviewed')
    return catalogChangeKinds.includes(item.kind) ? { group: 'review', label: 'Aguarda aplicação' } : { group: 'manual', label: 'Liberado para uso manual' };
  if (['approved', 'awaiting_review'].includes(item.status))
    return { group: 'review', label: 'Aguarda revisão administrativa' };
  if (item.status === 'sent') return { group: 'closed', label: 'Envio registrado pela administração' };
  if (item.status === 'archived') return { group: 'closed', label: 'Arquivada sem exclusão' };
  if (item.status === 'rejected') return { group: 'closed', label: 'Rejeitada' };
  if (item.status === 'vetoed') return { group: 'closed', label: 'Vetada pelo CEO' };
  if (item.status === 'unchanged') return { group: 'closed', label: 'Sem alteração no site' };
  return { group: 'debate', label: 'Apenas debate' };
}

export function matchesDecision(row, { agent, impact, status }) {
  const participants = [row.author_id, row.from_agent, row.to_agent, ...Object.keys(row.votes || {})];
  if (row.kind === 'council_decision') participants.push('council', 'ceo');
  return (!agent || participants.includes(agent)) &&
    (!impact || decisionImpact(row) === impact) &&
    (!status || decisionResult(row).group === status);
}
