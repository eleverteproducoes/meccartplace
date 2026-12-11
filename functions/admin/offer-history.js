import { offerProduct, priceHistory, recordPrice } from '../../lib/offer-history.js';
import { productId } from '../../assets/marketing-model.js';

const fail=(error,status)=>Response.json({error},{status});

async function withProduct({env,request}, action) {
 const id=new URL(request.url).searchParams.get('product');
 if(!productId(id))return fail('Produto inválido.',400);
 try {
  const product=await offerProduct(env.TRAFFIC_DB,id);
  if(!product)return fail('Produto indisponível no catálogo.',404);
  return await action(env.TRAFFIC_DB,product);
 } catch {
  return fail('Histórico de preços indisponível.',503);
 }
}

export function onRequestGet(context) {
 return withProduct(context,async(db,product)=>Response.json({history:await priceHistory(db,product)}));
}

export function onRequestPost(context) {
 const {request}=context;
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')return fail('Origem ou formato inválido.',403);
 const size=Number(request.headers.get('Content-Length'));
 if(!size||size>500)return fail('Registro inválido.',400);
 return withProduct(context,async(db,product)=>{
  const body=await request.json().catch(()=>null);
  if(!body||!await recordPrice(db,product,body))return fail('Preço inválido.',400);
  return Response.json({history:await priceHistory(db,product)});
 });
}
