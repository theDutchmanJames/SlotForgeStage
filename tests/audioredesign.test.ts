const assert=require('node:assert/strict');
const E=require('../renderer/engine'),A=require('../renderer/announcer'),C=A.catalogue,S=require('../renderer/sound');
let count=0;function test(name: string,fn: () => void){S.stop();S.resetCool();fn();count++;console.log('ok '+name);}
const entries=[{lane:0,driverId:'a',driverName:'Alex',nickname:'Ace'},{lane:1,driverId:'b',driverName:'Sam'}];
const race=(cfg={})=>{const r=E.createRace({type:'race',laps:100,entries,...cfg});r.start(0);r.cars.forEach((c: SF.Car)=>c.started=true);return r;};
const opts=(...ids: string[])=>({calls:Object.fromEntries(ids.map(id=>[id,{on:true}]))});
const watch=(r: SF.Race,o: object)=>{const a: SF.AnnouncerTestHandle=A.create(o);a.observe(r,{phase:'running',now:0});return (t: number,phase='running',extra={})=>a.observe(r,{phase,now:t,...extra});};
const has=(es: SF.ObservedCall[],id: string)=>es.filter((e)=>e.call===id);
test('new calls are unique, documented and quiet in new and old audio sets',()=>{
 assert.equal(C.definitions.length,20);assert.equal(new Set(A.CALLS.map((c: SF.AnnouncerTestCall)=>c.id)).size,A.CALLS.length);
 C.definitions.forEach(([id]: [string, ...unknown[]])=>{assert.equal(S.defaultSet().calls[id].on,false);assert.equal(S.choose({calls:{}},id,A.SAMPLE),null);});
 A.CALLS.forEach((c: SF.AnnouncerTestCall)=>c.lines.forEach((t: string)=>assert.deepEqual(C.inspect(t,c,A.SAMPLE),{unknown:[],missing:[]})));
});
test('normalisation preserves recordings, custom wording, conditions and settings',()=>{
 const old={id:'old',name:'Club',futureOption:42,calls:{tyrenew:{on:false,lines:[{text:'Custom tyres!',file:'data:audio/wav;base64,AA',only:{driver:'a'}}]},winner:{on:true,lines:[{text:'{driver} wins the race!'}]}}};
 const d=S.normalize(old);assert.equal(d.futureOption,42);assert.deepEqual(d.calls.tyrenew,old.calls.tyrenew);assert.equal(d.calls.winner.lines[0].text,'{driver} leads the provisional results');assert.equal(old.calls.winner.lines[0].text,'{driver} wins the race!');
 assert.equal(S.profile(d,'Broadcast').calls.tyrenew.lines[0].file,old.calls.tyrenew.lines[0].file);
});
test('unsupported or missing values choose a valid fallback; heat/final concatenation remains compatible',()=>{
 const d=S.defaultSet();d.calls.penalty.lines=[{text:'Bad {time}',only:{driver:'a'}},{text:'Points {points}'}];
 assert.equal(S.choose(d,'penalty',{driver:'Alex',points:3},()=>0,{driverId:'a'}).text,'Points 3');
 d.calls.prerace.lines=[{text:'Heat {heat}{final}'}];assert.equal(S.choose(d,'prerace',{heat:'',final:'B'}).text,'Heat B');
 d.calls.racesummary={on:true,lines:[{text:'Range {fuellaps}'},{text:'{driver} is racing'}]};assert.equal(S.choose(d,'racesummary',{driver:'Alex',fuellaps:''},()=>0).text,'Alex is racing');
});
test('three-decimal time and record improvements preserve milliseconds',()=>{
 assert.equal(A.speakTime(10421,3),'10.421');assert.equal(A.speakDiff(6,3),'0.006 seconds');
 const r=race(),w=watch(r,{spokenDecimals:3,base:{track:10427}});r.cross(0,10421);const es=w(10421),record=has(es,'trackrecord')[0];
 assert.ok(record);assert.equal(record.vars.time,'10.421');assert.equal(record.vars.improved,'0.006 seconds');assert.equal(record.vars.best,'10.421');
});
test('hardware connection calls are edges, named per interface, with no invented initial reconnect',()=>{
 const r=race(),w=watch(r,opts('hardwarelost','hardwareback')),hw=(id: string,connected: boolean)=>({hardware:{id,name:id,connected}});
 assert.equal(has(w(1,'running',hw('plugin',true)),'hardwareback').length,0);
 assert.equal(has(w(2,'running',hw('plugin',false)),'hardwarelost').length,1);assert.equal(has(w(3,'running',hw('plugin',false)),'hardwarelost').length,0);
 assert.equal(has(w(4,'running',hw('plugin',true)),'hardwareback')[0].vars.interface,'plugin');
});
test('review edits announce actual invalidation, restoration and classification changes once',()=>{
 const r=race(),w=watch(r,opts('lapinvalid','laprestored','resultcorrected'));r.cross(0,10000);w(10000);r.stop(11000);w(11000,'review');
 r.setInvalid(0,0,true);assert.equal(has(w(11000,'review'),'lapinvalid').length,1);assert.equal(has(w(11000,'review'),'lapinvalid').length,0);
 r.setInvalid(0,0,false);assert.equal(has(w(11000,'review'),'laprestored').length,1);
 r.cars[0].extraMs+=5000;assert.equal(has(w(11000,'review'),'resultcorrected').length,1);
});
test('penalty escalation replaces the unserved tier and suppresses duplicate generic calls',()=>{
 const r=race({penalty:E.penaltyConfig({ruleMode:'custom',rules:[{from:1,pit:8},{from:3,pit:15}]})}),w=watch(r,opts('penaltyconsequence','penaltyupgrade'));
 r.addPoints(0,1,1000);let es=w(1000);assert.equal(has(es,'penaltyconsequence').length,1);assert.equal(has(es,'penalty').length,0);assert.equal(has(es,'specialpenalty').length,0);
 r.addPoints(0,2,2000);es=w(2000);assert.equal(has(es,'penaltyupgrade')[0].vars.requiredstop,'15 seconds');assert.equal(r.cars[0].pending.length,1);assert.equal(has(es,'penaltyconsequence')[0].vars.pointstotal,3);
});
test('final results and championship calls use saved classification and awarded scoring',()=>{
 const es=C.resultCalls({standings:[{pos:1,driverName:'Sam',driverId:'b',laps:10,best:10000},{pos:2,driverName:'Alex'}]});assert.equal(es[1].vars.driver,'Sam');
 assert.equal(C.champCalls({state:'race',awarded:false}).length,0);
 const view={state:'race',awarded:true,round:2,decided:1,total:2,rows:[{driverId:'a',name:'Alex',round:25,total:43,pos:1}],before:{drivers:[{id:'b',pos:1}]},after:{drivers:[{id:'a',name:'Alex',total:43,pos:1}]}};
 let out=C.champCalls(view);assert.equal(has(out,'roundpoints')[0].vars.championshippoints,43);assert.equal(has(out,'champleader').length,1);assert.equal(has(out,'champwinner').length,0);view.decided=2;assert.equal(has(C.champCalls(view),'champwinner').length,1);
});
test('sound then speech completes in order; expired commentary cannot displace an essential call',()=>{
 const d=S.defaultSet(),played: string[]=[],pending: (() => void)[]=[];let clock=0;S.state.now=()=>clock;S.state.backend={stop(){},file(_u: string,_o: unknown,done: () => void){played.push('file');pending.push(done);},speak(t: string,_o: unknown,done: () => void){played.push(t);pending.push(done);}};
 d.calls.newleader.lines=[{text:'{driver}',file:'data:audio/wav;base64,AA',mode:'both'}];S.say(d,'newleader',{driver:'Alex'});assert.deepEqual(played,['file']);pending.shift()!();assert.deepEqual(played,['file','Alex']);
 S.say(d,'overtake',{driver:'Sam',other:'Alex',position:'first'});d.calls.resultsfinal.on=true;S.say(d,'resultsfinal',{});clock=20000;pending.shift()!();assert.match(played.at(-1)!,/The results are now final/);pending.shift()!();assert.equal(played.length,3);assert.ok(S.diagnostics.some((x: { why: string })=>x.why==='Expired while waiting'));S.state.now=()=>Date.now();
});
test('loop red-flag fade respects opt-in and resumes without starting duplicate players',()=>{
 const d=S.defaultSet();d.calls.ambcrowd={on:true,lines:[{file:'data:audio/wav;base64,AA'}],redPause:true,fadeIn:0,fadeOut:0};let players=0,vol;
 S.state.ambBackend={play(){players++;return{stop(){},volume(v: number){vol=v;}};}};S.ambientFor(d,'lightsout',{});S.ambientFor(d,'redflag',{});assert.equal(vol,0);S.ambientFor(d,'greenflag',{});assert.ok(vol!>0);assert.equal(players,1);
});
test('results finalisation preserves heat-point announcements already waiting',()=>{
 const d=S.defaultSet(),played: string[]=[],next: (() => void)[]=[];['heatpoints','resultsfinal','finalwinner'].forEach(id=>d.calls[id].on=true);
 S.state.backend={stop(){},speak(t: string,_o: unknown,done: () => void){played.push(t);next.push(done);}};
 S.say(d,'heatpoints',{driver:'Alex',heatpoints:10});S.say(d,'heatpoints',{driver:'Sam',heatpoints:8});S.say(d,'resultsfinal',{});S.say(d,'finalwinner',{driver:'Alex'});
 while(next.length)next.shift()!();assert.deepEqual(played,['Alex, 10 heat points.','Sam, 8 heat points.','The results are now final.','The confirmed winner is Alex.']);
});
S.stop();console.log(`${count} audio redesign integration groups passed`);
