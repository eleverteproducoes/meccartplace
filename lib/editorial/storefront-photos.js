import { publishedProducts } from '../../assets/published-catalog.js';
import { enabledEditorialPhotos } from '../../assets/produtos/enabled-editorial-photos.js';

// Presentation only: the approved catalog and partner links remain untouched.
// Manufacturer assets are reviewed for exact variant; copyright permission is
// not inferred from publication by the manufacturer or from this credit.
const photos=Object.freeze({
 'redmi-buds-6-play':Object.freeze({src:'/assets/produtos/redmi-buds-6-play/01-hero-estojo-aberto.webp',alt:'Redmi Buds 6 Play preto, fones sem haste e estojo aberto',credit:'Imagem: divulgação/Xiaomi'}),
 'apple-usbc-20w':Object.freeze({src:'/assets/produtos/apple-20w-usbc/01-hero-frente.webp',alt:'Adaptador Apple USB-C 20 W MUVU3BZ/A, padrão brasileiro',credit:'Imagem: divulgação/Apple'}),
 'samsung-windfree':Object.freeze({src:'/assets/produtos/samsung-windfree/01-hero-unidade-interna.webp',alt:'Unidade interna Samsung WindFree AI Pro 12.000 BTU AR60H12D1AWNAZ',credit:'Imagem: divulgação/Samsung'}),
});
export function editorialCardPhoto(item){
 if(!item||!item.visible||item.images?.length)return null;
 const product=publishedProducts.find(p=>p.link===item.link&&p.image===item.image);
 const photo=product?photos[product.slug]:null;
 return photo&&enabledEditorialPhotos.includes(photo.src)?photo:null;
}
