// Run only against Ollama already installed locally. No model install, external API or spend.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {restoreRun,startTask,makePrompt,recordResult,taskState} from '../assets/multiagent-pilot-model.js';
const base='http://127.0.0.1:11434';
export async function runLocalQwen(run,model='qwen3.5:4b',{fetcher=fetch,clock=Date.now}={}){
  if(!/^qwen[0-9a-z.:-]{1,35}$/i.test(model)||/cloud|remote/i.test(model))throw Error('Selecione um Qwen local existente.');
  if(!['pronto','em andamento'].includes(taskState(run,'qwen')))throw Error('Tarefa Qwen já finalizada.');
  let get;try{get=await fetcher(base+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)});}catch{throw Error('Ollama local indisponível em 127.0.0.1:11434. Inicie a instalação existente no PC. Nenhuma chamada externa.');}
  if(!get.ok)throw Error('Ollama local indisponível.');
  const installed=(await get.json()).models??[];
  if(!installed.some(m=>(m.name===model||m.model===model)&&Number(m.size)>0&&!m.remote_host&&!m.remote_model))throw Error('Modelo não instalado localmente. Nenhum download foi iniciado.');
  run=startTask(run,'qwen',clock());
  const res=await fetcher(base+'/api/chat',{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:false,think:false,options:{num_gpu:0,num_thread:4,num_predict:512,temperature:0.25},keep_alive:0,messages:[{role:'user',content:makePrompt(run,'qwen')}]})});
  if(!res.ok)throw Error('Ollama falhou (HTTP '+res.status+'). Nada registrado.');
  const data=await res.json();
  if(data.done!==true||data.model!==model)throw Error('Resposta local incompleta ou de modelo divergente.');
  return recordResult(run,'qwen',{result:data.message?.content,source:'arquivo-local',now:clock()});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const [input,output,model]=process.argv.slice(2);if(!input||!output||resolve(input)===resolve(output))throw Error('Use: node scripts/multiagent-qwen.mjs entrada.json saida.json qwen3.5:4b');
  const run=restoreRun(await readFile(input,'utf8'));
  const result=await runLocalQwen(run,model);
  await writeFile(output,JSON.stringify(result,null,2),{flag:'wx'});
  console.log('Entrega Qwen recebida localmente. Importe a saída no laboratório. Nenhuma publicação.');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
