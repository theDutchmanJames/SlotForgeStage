// The previews (Widget Studio, Layout Editor, palette) draw with the code of the race screen, and change nothing.
const assert=require('assert/strict');
const W=require('../renderer/widgets'), P=require('../renderer/widgetpreview'), T=require('../renderer/timing'), B=require('../renderer/widgetcompose');
let checks=0;const eq=(a: unknown,b: unknown,m: string)=>{assert.deepEqual(a,b,m);checks++;};
for(const d of W.REGISTRY){
 const w=W.newWidget(d.type,1,0,0),before=JSON.stringify(w);
 eq(d.sample(1,w),T.content(w,P.state(w)).html,d.type+' registry uses production renderer');eq(W.sampleOf(d,1,w),d.sample(1,w),d.type+' shared entry point');
 eq(JSON.stringify(w),before,d.type+' saved widget unchanged');
}
for(const scope of ['race','lane'])for(const scenario of ['race','long','called','tree','running','red']){
 const S=P.state({}, {scenario});eq(B.sampleValues(scope,scenario,1),T.composeValues(S,scope==='lane'?S.carByLane(1):null),'Builder values '+scope+'/'+scenario);
}
const w={type:'textlane',lane:1,opt:{composition:B.template('lane')},previewContext:{layout:{laneColors:[{bg:'#123456'},{bg:'#abcdef'}]}}};eq(W.sampleOf(W.def(w.type),1,w),T.content(w,P.state(w)).html,'Builder placed content uses live values');
const picture='data:image/png;base64,aA==';eq(P.content({type:'logo',opt:{},previewContext:{clubLogo:picture}}).html.includes(picture),true,'club logo passed through');
eq(P.values('lane','missing',0).name,null,'missing-data rule test remains available');
const before=JSON.stringify(P.state({}).drag);for(const d of W.REGISTRY)P.content({type:d.type,lane:1,opt:{}});eq(JSON.stringify(P.state({}).drag),before,'preview rendering does not mutate the sample event');
console.log('PREVIEW PASSED:',checks,'checks');
