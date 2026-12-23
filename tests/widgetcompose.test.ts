const tidy = require('./tidy.cjs');
const assert=require('node:assert/strict'), C=require('../renderer/widgetcompose'), W=require('../renderer/widgets'), T=require('../renderer/timing'), Share=require('../renderer/liveshare');
/** An entry of the composer's catalogue (C.catalog): a value a block can show. */
interface WcTestCatalogEntry { key: string; type?: string }
/** A block of a composition (C.clean), the parts the test builds and reads. */
interface WcTestBlock { kind: string; id?: string; children?: WcTestBlock[] }
/** the sample race as the widgets draw from it (dragframe.ts shared), as far as this test reads it */
interface TestFrame { phase?: string; drag?: Record<string, unknown>; carByLane: (lane: number) => Record<string, unknown> }
let count=0;const test=(name: string,fn: () => void)=>{fn();count++;console.log('ok '+name);};
const P=require('../renderer/widgetpreview');
// the sample event at a moment, as the race window has it and as a second screen gets it (over the wire, as text)
const race=(moment='finish')=>P.state({previewMoment:moment}) as TestFrame;
const second=(S: TestFrame)=>{const v=Share.viewer(),wire=(x: unknown)=>JSON.parse(JSON.stringify(x)),f=S.drag!;v.feedStatic(wire({raceId:'compose',layout:{widgets:[]},pics:{}}));
 assert(v.feedDynamic(wire(Share.sender().pack({raceId:'compose',frame:f,phase:S.phase,bookVer:1,book:[],rows:[],show:null},0)),50000));return v.shared(50000);};
test('catalogue is unique and has every {variable} of the custom texts',()=>{const a=C.catalog('lane'),keys=a.map((x: WcTestCatalogEntry)=>x.key);assert.equal(new Set(keys).size,keys.length);for(const [k] of W.DRAG_LANE_VARS)assert(keys.includes(k),k);for(const k of ['inpit','pits','penpoints','lap','champ'])assert(!keys.includes(k),k);});
test('limits imported nesting and block count, repairs duplicate ids and rejects unsafe images',()=>{let n: WcTestBlock={kind:'value'};for(let i=0;i<100;i++)n={kind:'row',children:[n]};assert(JSON.stringify(C.clean({root:n})).length<10000);const d=C.clean({root:{kind:'row',children:Array.from({length:100},()=>({kind:'image',id:'same',image:'javascript:alert(1)'}))}});assert.equal(d.root.children.length,79);assert.equal(new Set(d.root.children.map((x: WcTestBlock)=>x.id)).size,79);assert.equal(d.root.children[0].image,'');});
test('typed rules distinguish missing, false and zero; first match wins',()=>{assert(C.test({key:'x',op:'eq',value:'0'},{x:0}));assert(!C.test({key:'x',op:'lt',value:'5'},{x:null}));assert(C.test({key:'x',op:'missing'},{}));assert(C.test({key:'x',op:'eq',value:'false'},{x:false}));assert(!C.test({key:'x',op:'lt',value:'5'},{x:'2 L'}));const n={rules:[{conditions:[{key:'x',op:'eq',value:'0'}],action:'hide'},{conditions:[{key:'x',op:'present'}],action:'text'}]};assert.equal(C.matched(n,{x:0}).action,'hide');});
test('text and rule replacements are escaped and unknown data does not become zero',()=>{const doc={root:{kind:'column',children:[{kind:'value',key:'name'},{kind:'text',text:'<b>{name}</b>'},{kind:'bar',key:'speed'}]}};const h=C.render(doc,{name:'<script>x</script>',speed:null});assert(!h.includes('<script>'));assert(h.includes('&lt;script&gt;'));assert(!h.includes('aria-valuenow'));assert(h.includes('—'));});
test('every template draws in the samples and in a race',()=>{const s=race();for(const kind of ['lane','timing','race','blank']){const w=W.newWidget(kind==='race'?'textrace':'textlane',0,0,0);w.opt={composition:C.template(kind)};assert(W.sampleOf(W.def(w.type),0,w).includes('wc-root'));const h=T.content(w,s).html;assert(h.includes('wc-root')&&!/undefined|NaN/.test(h),kind);}});
test('the readings are typed: a time is a number, a name is text, and what is not there is nothing',()=>{const s=race(),v=T.composeValues(s,s.carByLane(0));assert.equal(typeof v.et,'number');assert.equal(typeof v.name,'string');assert.equal(T.composeValues(race('called'),s.carByLane(0)).et,null,'no ET before the run');});
test('every numeric reading of the catalogue is a number or nothing at every moment',()=>{for(const m of ['called','tree','green','finish','red'])for(const scope of ['lane','race']){const s=race(m),v=T.composeValues(s,scope==='lane'?s.carByLane(0):null);
 for(const x of C.catalog(scope) as WcTestCatalogEntry[]){assert(x.key in v,scope+' '+m+' '+x.key);if(x.type==='number')assert(v[x.key]===null||Number.isFinite(v[x.key]),scope+' '+m+' '+x.key+': '+v[x.key]);else assert.notEqual(v[x.key],undefined);}}});
test('standard components keep their renderer; a custom widget inside a custom widget is unavailable',()=>{const s=race(),w=W.newWidget('textlane',0,0,0);w.opt={composition:{root:{kind:'component',component:'drrt'}}};const one=T.content({...w,type:'drrt',opt:undefined},s).html;assert(one&&T.content(w,s).html.includes(one));
 assert(!C.components('race').some((x: SF.WidgetKind)=>x.perLane));assert(!C.components('lane').some((x: SF.WidgetKind)=>['textlane','textrace','imagelane','imagerace'].includes(x.type)));w.opt={composition:{root:{kind:'component',component:'textlane',options:{text:'INSIDE'}}}};assert(!T.content(w,s).html.includes('INSIDE'));
 for(const c of C.components('lane')){w.opt={composition:{root:{kind:'component',component:c.type}}};assert.doesNotThrow(()=>T.content(w,s),c.type);}});
test('the race window and a second screen draw the same, and drawing changes nothing',()=>{for(const m of ['called','tree','finish','red']){const s=race(m),before=JSON.stringify(s.drag),v=second(s);for(const k of ['lane','timing','race'])for(const t of [C.template(k),C.freeTemplate(k)]){const w=W.newWidget(k==='race'?'textrace':'textlane',0,0,0);w.opt={composition:t};assert.equal(T.content(w,v).html,T.content(w,s).html,m+' '+k);}
 assert.deepEqual(T.composeValues(v,v.carByLane(1)),T.composeValues(s,s.carByLane(1)));assert.equal(JSON.stringify(s.drag),before);}});
test('malformed imported nodes, rules and containers cannot crash rendering',()=>{
  for(const doc of [null,[],42,{root:42},{root:[]},{root:{kind:'row',children:{}}},{root:{rules:[null,42,{conditions:{}},{conditions:[null,42]}]}}])
    assert.doesNotThrow(()=>C.render(doc),JSON.stringify(doc));
});
test('non-finite readings are unavailable and never produce invalid meter geometry',()=>{
  for(const value of [NaN,Infinity,-Infinity]){
    assert(C.test({key:'speed',op:'missing'},{speed:value}));
    assert(!C.test({key:'speed',op:'present'},{speed:value}));
    const html=C.render({root:{kind:'gauge',key:'speed'}},{speed:value});
    assert(!html.includes('aria-valuenow'));assert(!html.includes('NaN'));
  }
});
test('empty icon text can be supplied by a matching rule',()=>{
  const html=C.render({root:{kind:'icon',text:'',rules:[{conditions:[{key:'result',op:'eq',value:'Winner'}],action:'text',text:'WINNER'}]}},{result:'Winner'});
  assert(html.includes('WINNER'));
});
test('saved picture sets and teams travel with custom widgets and layouts',()=>{
  const Transfer=require('../main/transfer'),doc={root:{kind:'row',children:[{kind:'component',component:'avatar',options:{imageSet:'none'}},{kind:'component',component:'imagelane',options:{imageSet:'pics'}},{kind:'component',component:'teamname',options:{team:'team'}}]}};
  const data={imagesets:[{id:'pics',name:'Avatars',kind:'avatars'}],teams:[{id:'team',name:'Blue',drivers:[]}],customwidgets:[{id:'custom',name:'Custom',composition:doc}],layouts:[{id:'layout',widgets:[{type:'textlane',opt:{composition:doc}}]}]};
  for(const entity of ['customwidgets','layouts']){
    const bundle=Transfer.collect(data,{[entity]:[(data as Record<string, { id: string }[]>)[entity][0].id]});assert.equal(bundle.items.imagesets.length,1);assert.equal(bundle.items.teams.length,1);
    const DB=require('../main/db'),fs=require('fs'),os=require('os'),path=require('path'),dir=tidy(fs.mkdtempSync(path.join(os.tmpdir(),'composer-refs-')));
    try{const db=new DB(path.join(dir,'db.json'));Transfer.apply(db,bundle);const row=db.list(entity)[0],copied=entity==='customwidgets'?row.composition:row.widgets[0].opt.composition;
      assert.equal(copied.root.children[0].options.imageSet,'none');assert.equal(copied.root.children[1].options.imageSet,db.list('imagesets')[0].id);assert.equal(copied.root.children[2].options.team,db.list('teams')[0].id);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
  }
});
test('free canvas geometry, locks and groups survive database export and import',()=>{
  const DB=require('../main/db'),Transfer=require('../main/transfer'),fs=require('fs'),os=require('os'),path=require('path'),dir=tidy(fs.mkdtempSync(path.join(os.tmpdir(),'free-transfer-')));
  try{const a=new DB(path.join(dir,'a.json')),b=new DB(path.join(dir,'b.json')),doc=C.freeTemplate('timing');doc.root.children[0].locked=true;doc.root.children[1].frame.x=34.1234;
    const row=a.add('customwidgets',{name:'Free timing',type:'textlane',composition:doc});Transfer.apply(b,Transfer.collect(a.data,{customwidgets:[row.id]}));assert.deepEqual(b.list('customwidgets')[0].composition,doc);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
console.log('WIDGET COMPOSER PASSED ('+count+' groups)');
