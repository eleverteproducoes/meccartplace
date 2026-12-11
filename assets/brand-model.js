// Shared by the editor and the public renderer; only fixed CSS and validated values.
export const brandDefaults=Object.freeze({brandLogo:'/assets/logo.svg',brandFavicon:'/assets/favicon.svg',brandColors:'preset',brandAccent:'#D6B66B',brandInk:'#171719',brandPaper:'#F7F6F3',brandFont:'modern',brandButton:'soft',brandCards:'soft',brandHeader:'normal',brandFooter:'dark',brandLogoSize:'medium'});
export const palettes={signature:['#D6B66B','#171719','#F7F6F3'],minimal:['#B8CCE8','#213047','#F5F7FA'],midnight:['#96BBAF','#111827','#EDF4F1']};
export const choices={brandColors:['preset','custom'],brandFont:['modern','classic','system'],brandButton:['square','soft','pill'],brandCards:['square','soft','rounded'],brandHeader:['normal','sticky'],brandFooter:['dark','matching'],brandLogoSize:['small','medium','large']};
const hex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const media=v=>typeof v==='string'&&/^\/media\/[a-f0-9]{64}\.webp$/.test(v);
export function luminance(color){const c=color.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]}
export function contrast(a,b){const l=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (l[0]+.05)/(l[1]+.05)}
export function validBrand(f){
 return Object.entries(choices).every(([k,v])=>v.includes(f[k]))&&['brandAccent','brandInk','brandPaper'].every(k=>hex(f[k]))&&(f.brandColors!=='custom'||(contrast(f.brandInk,'#FFFFFF')>=4.5&&contrast(f.brandPaper,'#171719')>=4.5))&&(f.brandLogo===brandDefaults.brandLogo||media(f.brandLogo))&&(f.brandFavicon===brandDefaults.brandFavicon||media(f.brandFavicon));
}
export function brandValues(fields){
 const f={...brandDefaults,...fields};
 if(!validBrand(f))Object.assign(f,brandDefaults);
 const [accent,ink,paper]=f.brandColors==='custom'?[f.brandAccent,f.brandInk,f.brandPaper]:(Object.hasOwn(palettes,f.theme)?palettes[f.theme]:palettes.signature);
 return {...f,accent,ink,paper,buttonText:contrast(accent,'#171719')>=4.5?'#171719':contrast(accent,'#FFFFFF')>=4.5?'#FFFFFF':'#000000',accentOnInk:contrast(accent,ink)>=4.5?accent:'#FFFFFF',accentOnPaper:contrast(accent,paper)>=4.5?accent:'#171719'};
}
export function brandCSS(fields){
 const f=brandValues(fields);
 const fonts={modern:"'DM Sans',system-ui,sans-serif",classic:"Georgia,'Times New Roman',serif",system:"system-ui,sans-serif"};
 const heading=f.brandFont==='modern'?"'Plus Jakarta Sans',system-ui,sans-serif":fonts[f.brandFont];
 const button={square:'2px',soft:'8px',pill:'999px'}[f.brandButton];
 const card={square:'3px',soft:'16px',rounded:'28px'}[f.brandCards];
 const size={small:180,medium:250,large:300}[f.brandLogoSize];
 return 'body[data-store-theme]{--black:'+f.ink+';--cream:'+f.paper+';--gold:'+f.accent+';--red:'+f.accent+';--focus:'+f.accentOnPaper+';font-family:'+fonts[f.brandFont]+';background:'+f.paper+';color:#171719}'+
 'body[data-store-theme] header,body[data-store-theme] .hero,body[data-store-theme] .brand-message-inner{background:'+f.ink+'}'+
 'body[data-store-theme] .hero h1,body[data-store-theme] h2,body[data-store-theme] h3,body[data-store-theme] .category-name,body[data-store-theme] .hero-stamp strong{font-family:'+heading+'}'+
 'body[data-store-theme] .hero h1 span,body[data-store-theme] .eyebrow,body[data-store-theme] .brand-message .kicker{color:'+f.accentOnInk+'}'+
 'body[data-store-theme] .primary-btn,body[data-store-theme] .product-button,body[data-store-theme] .header-cta{background:'+f.accent+';color:'+f.buttonText+';border-radius:'+button+'}'+
 'body[data-store-theme] .primary-btn:hover,body[data-store-theme] .product-button:hover,body[data-store-theme] .header-cta:hover{background:'+f.accent+';filter:brightness(.93)}'+
 'body[data-store-theme] .product-card,body[data-store-theme] .category,body[data-store-theme] .featured-banner{border-radius:'+card+'}'+
 'body[data-store-theme] .header-main .logo img{width:'+size+'px;max-width:min(60vw,100%);max-height:88px;object-fit:contain}'+
 'body[data-store-theme] .footer-inner .logo img{width:'+Math.round(size*.84)+'px;max-height:88px;object-fit:contain}'+
 (f.brandColors==='custom'?'body[data-store-theme] .kicker,body[data-store-theme] .product-category,body[data-store-theme] .view-all,body[data-store-theme] .trust-icon{color:'+f.accentOnPaper+'}body[data-store-theme] .brand-message .kicker{color:'+f.accentOnInk+'}body[data-store-theme] .hero-copy,body[data-store-theme] .brand-message p,body[data-store-theme] .nav a,body[data-store-theme] .hero .text-link{color:#fff}':'')+
 (f.brandHeader==='sticky'?'body[data-store-theme] header{position:sticky;top:0;z-index:8}body[data-store-theme] section,body[data-store-theme] #novidades{scroll-margin-top:120px}':'')+
 (f.brandFooter==='matching'?'body[data-store-theme] footer{background:'+f.ink+'}':'');
}