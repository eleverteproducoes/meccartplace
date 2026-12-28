const transientStatus = new Set([408, 500, 502, 503, 504]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const isTimeout = error => ['TimeoutError', 'AbortError'].includes(error?.name);
const safeFailure = (code, model, attempts) => {
 const error = new Error('Gemini · ' + code + ' · modelo ' + model + ' · ' + attempts + ' tentativa(s).');
 error.name = 'GeminiRequestError';
 return error;
};

// Only retries generation requests. Agent operations and database writes are never replayed.
export async function generateWithDiagnostics({models, request, pause=sleep}) {
 let attempts=0, last='indisponível', model=models[0];
 for(let index=0;index<models.length&&attempts<3;index++){
  model=models[index];
  for(let retry=0;retry<2&&attempts<3;retry++){
   attempts++;
   let response;
   try {response=await request(model);} catch(error) {
    last=isTimeout(error)?'tempo limite excedido':'falha de conexão';
    if(retry===0&&attempts<3){await pause(500);continue;}
    throw safeFailure(last,model,attempts);
   }
   if(response.ok){
    let data;
    try {data=await response.json();}catch(error){
     last=isTimeout(error)?'tempo limite na resposta':'resposta inválida';
     if(isTimeout(error)&&retry===0&&attempts<3){await pause(500);continue;}
     throw safeFailure(last,model,attempts);
    }
    const raw=data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if(typeof raw!=='string'||!raw)throw safeFailure('resposta vazia',model,attempts);
    try{return JSON.parse(raw);}catch{throw safeFailure('JSON inválido',model,attempts);}
   }
   last='HTTP '+response.status;
   // Preserve model fallback for unavailable models; retry transient errors once.
   if(response.status===404)break;
   if(transientStatus.has(response.status)){
    if(retry===0&&attempts<3){await pause(500);continue;}
    if(response.status===503)break;
   }
   throw safeFailure(last,model,attempts);
  }
 }
 throw safeFailure(last,model,attempts);
}

export async function diagnosticStage(enabled, name, work) {
 if(!enabled)return work();
 try{return await work();}catch(error){
  const safe=error?.name==='GeminiRequestError'?error.message:
   ['TimeoutError','AbortError'].includes(error?.name)?'tempo limite excedido':'falha interna';
  const wrapped=new Error(name+' · '+safe);
  wrapped.name='AgentStageError';
  throw wrapped;
 }
}
