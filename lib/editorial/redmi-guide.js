import { publicOrigin } from './public-domain.js';
import { internalTrafficHref, trafficContext } from '../../assets/traffic-source.js';

const slug='redmi-buds-6-play-vale-a-pena-onibus-trabalho';
const canonical=publicOrigin+'/guia?slug='+slug;
const title='Redmi Buds 6 Play: aguenta a ida e volta do trabalho de ônibus?';
const seoTitle='Redmi Buds 6 Play aguenta a ida e volta do trabalho? Análise honesta (2026)';
const summary='Até 7,5 horas por carga nos fones e 36 horas totais com o estojo. Veja para quem vale a pena, as limitações e como comprar com segurança.';
// Etiqueta exclusiva redmiguia: anúncio MLB4554657139, verificado em 30/12/2026.
const affiliate='https://meli.la/1Fj9gQk';
const sources=[
 ['Xiaomi Brasil — ficha técnica','https://www.mi.com/br/product/redmi-buds-6-play/specs/'],
 ['Xiaomi Brasil — autonomia, condições de teste e funções','https://www.mi.com/br/product/redmi-buds-6-play/'],
 ['Xiaomi — especificações do modelo M2420E1','https://www.mi.com/latin-es/product/redmi-buds-6-play/specs/'],
 ['Xiaomi — FAQ de carregamento e cabo','https://www.mi.com/global/support/faq/details/KA-309070/'],
 ['Varejo brasileiro — referência comercial XM812PRE','https://www.kabum.com.br/produto/909777/fone-de-ouvido-bluetooth-xiaomi-redmi-buds-6-play-tws-preto-xm812pre'],
];
const specs=[
 ['Modelo / referência','M2420E1 (fabricante) / XM812PRE (referência comercial no varejo brasileiro)'],
 ['Design','Preto, intra-auricular, sem haste'],
 ['Peso','3,6 g por fone'],
 ['Bateria dos fones','57 mAh por fone; até 7,5 h por carga'],
 ['Bateria do estojo','600 mAh; até 36 h totais com recargas no estojo'],
 ['Conectividade','Bluetooth 5.4; aplicativo Xiaomi Earbuds'],
 ['Proteção','IPX4 nos fones (suor e respingos leves); não no estojo'],
 ['ANC / cabo USB-C','Sem ANC para música; cabo de carregamento não incluso no pacote padrão'],
];
const faq=[
 ['O Redmi Buds 6 Play dura 36 horas sem recarregar?','Não. São até 7,5 horas por carga nos fones e até 36 horas de uso total com recargas no estojo, nas condições de teste do fabricante.'],
 ['Serve para ir e voltar do trabalho de ônibus?','Em princípio, sim. Uma hora de ida e uma de volta consomem duas horas por dia, abaixo da autonomia anunciada de até 7,5 horas. A duração real depende do volume, uso e estado da bateria.'],
 ['O Redmi Buds 6 Play tem cancelamento ativo de ruído (ANC)?','Não. A redução de ruído é para chamadas; não equivale ao cancelamento ativo de ruído durante músicas.'],
 ['O cabo USB-C vem na caixa?','Não no pacote padrão, segundo a Xiaomi. Confira o conteúdo do anúncio, pois o vendedor pode oferecer um kit diferente.'],
 ['O Redmi Buds 6 Play é à prova d’água?','Não. A proteção IPX4 dos fones é para respingos leves. O estojo não tem essa proteção; não mergulhe nem use no banho.'],
];
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const redmiGuide=Object.freeze({slug,title,summary});
export function renderRedmiGuide(request, nonce) {
 const internal=href=>internalTrafficHref(href,request.url,trafficContext(request.url));
 const graph={
  '@context':'https://schema.org',
  '@graph':[
   {'@type':'Article','@id':canonical+'#artigo',headline:title,description:summary,inLanguage:'pt-BR',mainEntityOfPage:canonical,author:{'@type':'Organization',name:'MECCARTPLACE'},publisher:{'@type':'Organization',name:'MECCARTPLACE'},about:{'@id':canonical+'#produto'},citation:sources.map(([,url])=>url)},
   {'@type':'Product','@id':canonical+'#produto',name:'Redmi Buds 6 Play',brand:{'@type':'Brand',name:'Redmi'},model:'M2420E1',color:'Preto',description:'Fones Bluetooth sem haste. Até 7,5 h por carga e até 36 h totais com o estojo. Sem ANC para música.',additionalProperty:specs.map(([name,value])=>({'@type':'PropertyValue',name,value}))},
   {'@type':'FAQPage','@id':canonical+'#faq',mainEntity:faq.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))}
  ]
 };
 const html=`<!doctype html><html lang="pt-BR"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${esc(seoTitle)} | MECCARTPLACE</title><meta name="description" content="${esc(summary)}">
 <link rel="canonical" href="${esc(canonical)}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:type" content="article"><meta property="og:title" content="${esc(seoTitle)} | MECCARTPLACE"><meta property="og:description" content="${esc(summary)}"><link rel="icon" href="/assets/favicon.svg">
 <script type="application/ld+json" nonce="${nonce}">${JSON.stringify(graph).replace(/</g,'\\u003c')}</script>
 <link rel="preconnect" href="https://fonts.googleapis.com">
 <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
 <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
 <link rel="stylesheet" href="/assets/storefront.css">
 <link rel="stylesheet" href="/assets/editorial-guide.css">
 </head><body class="editorial-guide">
 <a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
 <header><div class="header-main">
 <a class="logo" href="${esc(internal('/#inicio'))}" aria-label="MECCARTPLACE"><img src="/assets/logo.svg" alt="MECCARTPLACE"></a>
 <a class="header-search" href="${esc(internal('/#catalog-busca'))}" aria-label="Buscar produtos">Buscar</a>
 <button class="menu-toggle" id="menuToggle" type="button" aria-label="Abrir menu" aria-controls="mainNav" aria-expanded="false">☰</button>
 <nav class="nav" id="mainNav" aria-label="Navegação principal"><a href="${esc(internal('/#inicio'))}">Início</a><a href="${esc(internal('/#categorias'))}">Categorias</a><a href="${esc(internal('/#destaques'))}">Destaques</a><a href="${esc(internal('/guia'))}" aria-current="page">Guias</a><a href="${esc(internal('/#como-funciona'))}">Como funciona</a><a href="${esc(internal('/#sobre'))}">Sobre nós</a></nav>
 <a class="header-cta" href="${esc(internal('/#novidades'))}">BUSCAR PRODUTOS</a>
 </div></header><main class="guide-wrap" id="conteudo"><nav class="page-breadcrumb" aria-label="Caminho de navegação"><a href="${esc(internal('/'))}">Início</a><span aria-hidden="true">›</span><a href="${esc(internal('/guia'))}">Guias</a><span aria-hidden="true">›</span><span aria-current="page">Redmi Buds 6 Play</span></nav>
 <article><p class="kicker">GUIA DE COMPRA · ÁUDIO</p><h1>${esc(title)}</h1>
 <p class="verdict"><strong>Veredito rápido:</strong> Sim, para quem busca um fone de entrada, leve e discreto, sem haste. O Redmi Buds 6 Play (M2420E1) tem <strong>até 7,5 horas por carga nos fones</strong> e <strong>até 36 horas totais com o estojo</strong>, Bluetooth 5.4 e pesa 3,6 g por lado. Não tem cancelamento ativo de ruído (ANC) para música, e o cabo USB-C não integra o pacote padrão.</p>
 <section class="offer offer-quick" aria-label="Oferta atual após o veredito"><a class="btn" data-traffic-product="redmi-buds-6-play" href="${esc(affiliate)}" target="_blank" rel="sponsored nofollow noopener">Conferir preço e estoque no Mercado Livre ↗</a><p><strong>Publicidade · link de afiliado.</strong> Podemos receber comissão pela compra. Confira preço, estoque e frete na loja.</p></section>
 <p class="note">Análise editorial baseada na documentação do fabricante, não em teste presencial. Autonomia anunciada pela Xiaomi em condições controladas, com volume de 50% e codec SBC; pode variar na prática.</p>
 <div class="guide-photos" data-redmi-photos="hero" hidden></div><h2>Quanto tempo dura no trajeto?</h2><p>Imagine uma hora de ida e uma de volta: seriam duas horas de áudio por dia. A autonomia anunciada cobre esse exemplo em uma carga, mas o resultado real depende do volume, uso de chamadas e estado da bateria. As 36 horas incluem recargas no estojo, não 36 horas contínuas nos fones.</p>
 <h2>Ficha técnica</h2><table><caption>Especificações do Redmi Buds 6 Play preto</caption><tbody>${specs.map(([name,value])=>`<tr><th scope="row">${esc(name)}</th><td>${esc(value)}</td></tr>`).join('')}</tbody></table><div class="guide-photos" data-redmi-photos="details" hidden></div>
 <h2>O que ele NÃO tem</h2><ul><li><strong>ANC:</strong> a redução de ruído para chamadas não cancela ativamente o barulho do ônibus nas músicas.</li><li><strong>Cabo USB-C incluso:</strong> não acompanha o pacote padrão; confirme se o anúncio oferece algum acessório extra.</li><li><strong>Proteção do estojo contra água:</strong> IPX4 vale para os fones, não para o estojo.</li></ul>
 <div class="guide-photos" data-redmi-photos="fit" hidden></div><h2>Checklist para comprar com segurança no Mercado Livre</h2><ol><li>Confira o modelo M2420E1 e a homologação correspondente na <a href="https://www.gov.br/anatel/pt-br" rel="noopener">Anatel</a>.</li><li>Priorize loja oficial ou vendedor bem avaliado, como MercadoLíder Platinum; confira reputação e condições do anúncio.</li><li>Confira envio Full, Compra Garantida, frete, política de devolução e prazo antes de pagar. São sinais de confiança, não garantias de autenticidade.</li><li>Ao receber, confira embalagem, modelo e reconhecimento pelo app Xiaomi Earbuds. O pareamento, sozinho, não comprova autenticidade.</li></ol>
 <section class="offer" aria-label="Oferta do produto"><h2>Confira a oferta atual</h2><a class="btn" data-traffic-product="redmi-buds-6-play" href="${esc(affiliate)}" target="_blank" rel="sponsored nofollow noopener">Conferir preço e estoque no Mercado Livre ↗</a><p>Preço, estoque e frete podem mudar. <strong>Publicidade · link de afiliado.</strong> Podemos receber comissão pela compra.</p></section>
 <section><h2>Perguntas frequentes</h2>${faq.map(([q,a])=>`<details open><summary><strong>${esc(q)}</strong></summary><p>${esc(a)}</p></details>`).join('')}</section>
 <section><h2>Fontes consultadas</h2><ul>${sources.map(([name,url])=>`<li><a href="${esc(url)}" rel="noopener">${esc(name)}</a></li>`).join('')}</ul><p class="note">A referência XM812PRE aparece no varejo brasileiro; o modelo do fabricante é M2420E1.</p></section>
 </article></main>
 <nav class="mobile-catalog-nav" aria-label="Atalhos da vitrine">
 <a href="${esc(internal('/#novidades'))}">Ofertas</a>
 <a href="${esc(internal('/guia'))}" aria-current="page">Guias</a>
 <a href="${esc(internal('/#catalog-salvos'))}">Salvos</a>
 </nav>
 <footer><div class="footer-inner">
 <div><a class="logo" href="${esc(internal('/#inicio'))}" aria-label="MECCARTPLACE"><img src="/assets/logo.svg" alt="MECCARTPLACE"></a><p class="footer-copy">Um universo de produtos e descobertas. Explore, compare e encontre novas possibilidades.</p></div>
 <div class="footer-links">
 <div class="footer-column"><strong>EXPLORE</strong><a href="${esc(internal('/#inicio'))}">Início</a><a href="${esc(internal('/#categorias'))}">Categorias</a><a href="${esc(internal('/#destaques'))}">Destaques</a><a href="${esc(internal('/guia'))}">Guias editoriais</a><a href="${esc(internal('/produto/samsung-windfree'))}">Samsung WindFree</a><a href="${esc(internal('/produto/redmi-buds-6-play'))}">Redmi Buds 6 Play</a><a href="${esc(internal('/produto/apple-usbc-20w'))}">Carregador Apple 20 W</a></div>
 <div class="footer-column"><strong>MECCARTPLACE</strong><a href="${esc(internal('/#sobre'))}">Sobre nós</a><a href="${esc(internal('/#como-funciona'))}">Como funciona</a><a href="/privacidade">Privacidade</a><a href="/termos">Termos de uso</a><a href="mailto:eleverteproducoes@gmail.com">Contato</a></div>
 </div></div><div class="footer-bottom"><span>© 2027 MECCARTPLACE. Todos os direitos reservados.</span><span>Alguns links poderão gerar comissões de afiliados, sem custo adicional para você.</span></div></footer>
 <script src="/assets/menu.js" defer nonce="${nonce}"></script><script src="/assets/traffic.js" type="module" nonce="${nonce}"></script><script src="/assets/produtos/redmi-guide-photos.js" type="module" nonce="${nonce}"></script></body></html>`;
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'nonce-"+nonce+"' 'strict-dynamic'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
}
