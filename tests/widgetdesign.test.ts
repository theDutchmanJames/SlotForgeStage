/** the sample race as the widgets draw from it (dragframe.ts shared), as far as this test reads it */
interface TestFrame { phase?: string; drag?: Record<string, unknown> }
const assert=require('node:assert/strict');
const F=require('../renderer/frame'), D=require('../renderer/widgetdesign'), W=require('../renderer/widgets'), P=require('../renderer/widgetpreview'), T=require('../renderer/timing');
const rules=[{field:'tyres',op:'gt',value:'10',target:'text-border',color:'#ff0000'},{field:'tyres',op:'gt',value:'5',target:'border',color:'#ffbd45'}];
assert.equal(D.evaluate(rules,{tyres:15}).index,0);
assert.equal(D.evaluate(rules,{tyres:8}).index,1);
for(const tyres of [null,undefined,NaN,'',' ',[],false,2])assert.equal(D.evaluate(rules,{tyres}),null);
assert.equal(D.evaluate([{...rules[0],enabled:false},rules[1]],{tyres:15}).index,1);
assert.equal(D.evaluate([{field:'result',op:'eq',value:'Winner'}],{result:'winner'}).index,0);
assert.equal(D.cleanRules([{field:'inpit'},{field:'penpoints'}]).length,0,'a rule on a reading of the lap app is dropped');
assert.equal(D.cleanRules([{field:'__proto__'},{field:'tyres',color:'url(x)',target:'<x>'}]).length,1);
assert.equal(D.cleanRules([{field:'tyres',color:'url(x)'}])[0].color,'#ffbd45');
assert.equal(D.cleanRules([{field:'fuelpct'}]).length,0,'a rule on a removed value is dropped');
assert.equal(D.cleanRules(Array(30).fill(rules[0])).length,12);
assert.deepEqual(D.cleanStyles([{id:'bad',style:[]},{id:'bad2',style:{unknown:10}}]),[]);
const imported=D.cleanStyles([{id:'one',style:{typography:{valueSize:900,outline:.75,shadow:'nonsense',junk:1},fonts:{value:'not-a-font'},valueBold:'false',textColor:'url(x)',valueAlign:'invalid'}},{id:'one',style:{valueBold:true}}]);
assert.equal(imported.length,1,'duplicate saved IDs cannot change multiple unrelated styles');
assert.deepEqual(imported[0].style,{typography:{valueSize:200,outline:.75,shadow:'none'},fonts:{}},'imported styles use the same validation as controls');
const original={...W.newWidget('drrt',0,0,0),w:200,h:100,appearance:{source:'custom',baseColor:'#fff',separatePadding:true,paddingTop:2,paddingRight:30,paddingLeft:4,paddingBottom:7,contentGap:15},typography:{outline:.75,shadow:'soft',effectColor:'#111'},designRules:rules};
const layout={widgets:[original],widgetAppearance:{accent:'lane'},widgetStyles:[]};
const style=D.saveStyle(layout,original,'Club timing'),copy={...W.newWidget('dret',1,90,60),opt:{note:'x'}},linked={...W.newWidget('name',2,40,80)};
layout.widgets.push(copy,linked);const content=JSON.stringify([copy.type,copy.lane,copy.x,copy.y,copy.opt]);
D.applyStyle(copy,style);D.applyStyle(linked,style,true);
assert.equal(JSON.stringify([copy.type,copy.lane,copy.x,copy.y,copy.opt]),content);
assert.equal(copy.designRules,undefined);assert.equal(copy.appearanceStyle,undefined);assert.equal(linked.appearanceStyle,style.id);
original.appearance.baseColor='#112233';D.updateStyle(layout,original,style.id);
assert.equal(linked.appearance.baseColor,'#112233');assert.equal(copy.appearance.baseColor,'#ffffff');
assert.equal(linked.typography.outline,.75);
const restored=JSON.parse(JSON.stringify({...F.pickLayout(layout),widgets:layout.widgets}));
assert.equal(restored.widgetStyles[0].name,'Club timing');assert.equal(restored.widgets[2].appearanceStyle,style.id);
D.deleteStyle(restored,style.id);assert.equal(restored.widgets[2].appearanceStyle,undefined);assert.equal(restored.widgets[2].appearance.baseColor,'#112233');
assert.equal(F.cleanAppearance({paddingLeft:999,separatePadding:true}).paddingLeft,60);
assert.equal(F.typography({typography:{outline:.75,effectColor:'#abc',shadow:'soft'}}).outline,.75);
assert.equal(F.typography({typography:{outline:99,effectColor:'url(x)',shadow:'x'}}).outline,3);
// On the sample race, not only the rule by itself.
const at=(m: string)=>P.state({previewMoment:m}),win=[{field:'result',op:'eq',value:'Winner',target:'background',color:'#00ff00'}];
const S=at('finish'),before=JSON.stringify(S.drag),of=(s: TestFrame)=>[0,1].map(lane=>T.content({type:'name',lane,designRules:win},T.beginFrame(s)).designRule?.target||null);
assert.deepEqual(of(S).sort(),['background',null].sort(),'one lane won');assert.equal(JSON.stringify(S.drag),before,'presentation does not change the race');
assert.deepEqual(of(at('called')),[null,null],'the next pair clears the rule');
assert.match(D.panels(original,layout).rules,/First matching/);assert.match(D.panels(original,layout).styles,/Apply & link/);
// A rule at a threshold must mean the same thing on the race screen and a second screen.
const LS=require('../renderer/liveshare'),wire=(x: unknown)=>JSON.parse(JSON.stringify(x)),viewer=LS.viewer(),sender=LS.sender();
const feed=(s: TestFrame,now: number)=>viewer.feedDynamic(wire(sender.pack({raceId:'audit',frame:s.drag,phase:s.phase,bookVer:1,book:[],rows:[],show:null},now)),now);
viewer.feedStatic(wire({raceId:'audit',layout:restored,pics:{}}));assert(feed(S,50000));
assert.deepEqual(viewer.shared(50000).layout.widgetStyles,restored.widgetStyles,'saved styles travel to the shared layout');
const rt=T.composeValues(S,S.carByLane(0)).rt;assert(rt>0);for(const [op,d] of [['lt',1e-6],['lt',0],['gt',-1e-6]] as [string,number][]){const w={type:'name',lane:0,designRules:[{field:'rt',op,value:String(rt+d),color:'#ff0000'}]};
 assert.equal(!!T.content(w,S).designRule,d!==0);assert.deepEqual(T.content(w,viewer.shared(50000)).designRule,T.content(w,S).designRule,'a time is compared exactly, not as it is shown');}
assert(feed(at('called'),50001));assert.deepEqual(of(viewer.shared(50001)),[null,null],'the next message clears the rule');
console.log('WIDGET DESIGN PASSED: bounded presentation, rule priority/missing data, style isolation/linking/round-trip, arrangements and the race.');
