export async function onRequestGet({env,params,request}) {
 const match=/^([a-f0-9]{64})\.webp$/.exec(params.file);
 if(!match||!env.TRAFFIC_DB)return new Response('Não encontrado',{status:404});
 let row;
 try{row=await env.TRAFFIC_DB.prepare('SELECT bytes FROM media_library WHERE id=?').bind(match[1]).first()}catch{return new Response('Não encontrado',{status:404})}
 if(!row)return new Response('Não encontrado',{status:404});
 const headers={'Content-Type':'image/webp','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=31536000, immutable','Content-Security-Policy':"default-src 'none'; sandbox",'ETag':'"'+match[1]+'"'};
 if(request.headers.get('If-None-Match')===headers.ETag)return new Response(null,{status:304,headers});
 return new Response(Uint8Array.from(row.bytes),{headers});
}