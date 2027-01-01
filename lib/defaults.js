import { brandDefaults, appearanceDefaults, loginDefaults } from '../assets/brand-model.js';
export const initialSite = {
  "fields": {
    ...brandDefaults,
    ...appearanceDefaults,
    ...loginDefaults,
    "theme": "signature",
    "layout": "comfortable",
    "sections": "categories,featured,how,about",
    "sectionOrder": "catalog,featured,how,about",
    "heroButton": "EXPLORAR CATEGORIAS",
    "seoTitle": "MECCARTPLACE | Descubra. Compare. Escolha.",
    "seoDescription": "Curadoria de produtos, descoberta de marcas e ofertas de parceiros para escolhas conscientes.",
    "headline": "Boas escolhas começam com",
    "accent": "descobertas.",
    "intro": "Explore um universo de produtos, conheça novidades e encontre oportunidades selecionadas para facilitar suas escolhas.",
    "banner": "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1100&q=85",
    "catalogTitle": "Achados que merecem atenção.",
    "featuredTitle": "Mais possibilidades. Melhores descobertas.",
    "featuredText": "Explore os produtos da vitrine e consulte as ofertas no Mercado Livre.",
    "featuredImage": "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=85",
    "about": "Acreditamos que encontrar o produto certo deve ser uma experiência simples e agradável. Nossa proposta é conectar pessoas a descobertas, novidades e oportunidades em diferentes categorias.",
    "footer": "Um universo de produtos e descobertas. Explore, compare e encontre novas possibilidades.",
    "email": "eleverteproducoes@gmail.com"
  },
  "products": [
    {
      "id": "lattafa-yara",
      "category": "Perfumes",
      "name": "Lattafa Yara Eau de Parfum 100 ml",
      "description": "Uma fragrância importada para quem procura uma nova descoberta.",
      "image": "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=650&q=85",
      "link": "https://meli.la/1E7XCi9",
      "visible": true
    },
    {
      "id": "lattafa-asad",
      "category": "Perfumes",
      "name": "Lattafa Asad EDP 100 ml",
      "description": "Uma fragrância masculina importada para quem busca personalidade e presença.",
      "image": "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=650&q=85",
      "link": "https://meli.la/1Q7336B",
      "visible": true
    },
    {
      "id": "redmi-buds-6-play",
      "category": "Eletrônicos",
      "name": "Redmi Buds 6 Play",
      "description": "Fones sem fio para acompanhar sua rotina com praticidade.",
      "image": "https://images.unsplash.com/photo-1606220945770-b5b6c2c55bf1?auto=format&fit=crop&w=650&q=85",
      "link": "https://meli.la/2sUpm2o",
      "visible": true
    },
    {
      "id": "apple-usb-c-20w",
      "category": "Acessórios para celular",
      "name": "Adaptador de energia Apple USB-C 20W",
      "description": "Carregador compacto para dispositivos Apple compatíveis.",
      "image": "https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=650&q=85",
      "link": "https://meli.la/2YYDww2",
      "visible": true
    }
  ]
};
