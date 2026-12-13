export const adaptive=['researcher','publisher','analyst','partnerhunter'];
export const modes=['Evidências','Revisão crítica'];
const features=r=>[1,r.status==='warning'?1:0,r.duration_ms>30000?1:0,r.arm===0?-1:r.arm===1?1:0];
const predict=(w,x)=>1/(1+Math.exp(-w.reduce((s,v,i)=>s+v*x[i],0)));
export function train(rows){
 const samples=rows.filter(r=>r.rating===0||r.rating===1);
 const weights=[0,0,0,0],counts=[0,0];
 for(const r of samples)if(r.arm===0||r.arm===1)counts[r.arm]++;
 // Regularized logistic regression, re-fit from scratch so corrected ratings replace old labels.
 if(samples.length)for(let epoch=0;epoch<60;epoch++){
  const gradient=[0,0,0,0];
  for(const r of samples){
   const x=features(r),err=r.rating-predict(weights,x);
   for(let i=0;i<4;i++)gradient[i]+=err*x[i];
  }
  for(let i=0;i<4;i++)weights[i]+=0.5*(gradient[i]/samples.length-0.04*weights[i]);
 }
 const ready=samples.length>=10&&samples.some(r=>r.rating===1)&&samples.some(r=>r.rating===0);
 const fitted=ready&&Math.min(...counts)>=5&&Math.abs(weights[3])>0.15;
 return {counts,size:samples.length,ready,preferred:fitted?Number(weights[3]>0):null,
 priority:r=>ready?1-predict(weights,features(r)):0};
}
export function choose(model,random=Math.random()){
 return model.preferred===null?Number(random>=0.5):(random<0.1?1-model.preferred:model.preferred);
}