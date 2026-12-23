const assert=require('assert/strict');
const W=require('../renderer/widgets'),T=require('../renderer/timing'),P=require('../renderer/widgetpreview');
let checks=0;const check=(v: boolean,m: string)=>{assert.ok(v,m);checks++;};
for(const type of P.TYPES){
 const def=W.def(type);
 for(const lane of [0,1])for(const option of def.options||[]){
  const values=option.choices?option.choices.map((c: string[])=>c[0]):option.type==='checkbox'?[false,true]:option.type==='color'?['#123456']:option.type==='text'?['Custom <safe>']:[];
  for(const value of values){
   const w={type,lane,opt:{[option.key]:value}},before=JSON.stringify(w),live=T.content(w,P.state(w));
   assert.deepEqual(P.content(w),live,type+'.'+option.key+' preview/live parity');
   check(JSON.stringify(w)===before,'Preview/formatter does not mutate '+type+'.'+option.key);
   check(typeof W.sampleOf(def,lane,w)==='string',type+'.'+option.key+' sample');
  }
 }
}
console.log('WIDGET OPTION REGRESSIONS PASSED: '+checks+' checks');
