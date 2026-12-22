const {test}=require('node:test'),assert=require('node:assert/strict');
const SL=require('../renderer/serlines'),Sim=require('../renderer/serlinessim');
const {createRace}=require('../renderer/engine');
/** Web Serial getSignals() of the four pins */
const sig=(cts=false,dsr=false,dcd=false,ri=false)=>({clearToSend:cts,dataSetReady:dsr,dataCarrierDetect:dcd,ringIndicator:ri});
function link(cfg: object={}){const l=SL.createLink({now:()=>0});l.setConfig(cfg);l.setConnected(true);const hits: {lane:number;at:number;pin:string}[]=[],lines: {pin:string;on:boolean}[]=[];l.on((e: {type:string;lane:number;at:number;pin:string;on:boolean})=>e.type==='hit'?hits.push({lane:e.lane,at:e.at,pin:e.pin}):lines.push({pin:e.pin,on:e.on}));return {l,hits,lines};}

test('the PC Lap Counter setup is the default: CTS lane 1, DSR lane 2, any change, DTR and RTS off',()=>{
  assert.deepEqual(SL.config(),{lanes:[0,1,-1,-1],edge:'any',dtr:false,rts:false});
  assert.equal(SL.BAUD,9600);
  assert.deepEqual(SL.config({lanes:[3,'x',7,-4],edge:'sideways',dtr:1,rts:true}),{lanes:[3,-1,-1,-1],edge:'any',dtr:false,rts:true});
  assert.equal(SL.lanesCovered(SL.config()),2);
  assert.equal(SL.lanesCovered(SL.config({lanes:[1,2,-1,-1]})),0,'lane 1 has no pin');
  assert.equal(SL.lanesCovered(SL.config({lanes:[0,2,1,3]})),4);
});

test('a car on CTS counts once: the change away from rest counts, the change back does not; the first reading never counts',()=>{
  const {l,hits}=link();
  l.feed(sig(true),0);assert.equal(hits.length,0,'a pin that is on at connect rests that way');
  const r=link();
  r.l.feed(sig(),0);r.l.feed(sig(true),1000);r.l.feed(sig(false),1070);r.l.feed(sig(true),5300);r.l.feed(sig(false),5370);
  assert.deepEqual(r.hits.map(h=>[h.lane,h.at]),[[0,1000],[0,5300]]);
  assert.equal(r.lines.length,4,'every change is reported');
  assert.equal(r.l.changes,4);assert.equal(r.l.hits,2);
});

test('a pin that rests on counts when it switches off (either way); DSR is lane 2',()=>{
  const {l,hits}=link();
  l.feed(sig(false,true),0);l.feed(sig(false,false),2000);l.feed(sig(false,true),2060);l.feed(sig(false,false),6200);
  assert.deepEqual(hits.map(h=>[h.lane,h.pin,h.at]),[[1,'dsr',2000],[1,'dsr',6200]]);
});

test('a bounce within the hold time is one crossing; the race minimum lap time is the engine\'s',()=>{
  const {l,hits}=link();
  l.feed(sig(),0);l.feed(sig(true),1000);l.feed(sig(false),1010);l.feed(sig(true),1020);l.feed(sig(false),1090);
  assert.equal(hits.length,1);
  l.feed(sig(true),1000+SL.HOLD_MS+5);assert.equal(hits.length,2);
});

test('a car parked on the sensor: driving off is not a lap, however long it stood; the next pass counts',()=>{
  const {l,hits}=link();
  l.feed(sig(),0);l.feed(sig(true),1000);assert.equal(hits.length,1);
  for(let t=2000;t<=60000;t+=1000)l.feed(sig(true),t);
  l.feed(sig(false),60500);assert.equal(hits.length,1,'driving off the sensor is not a lap');
  l.feed(sig(true),64800);assert.deepEqual(hits.map(h=>h.at),[1000,64800]);
});
test('connected while a car stood on the sensor: that pin counts each pass as the car leaves, still once a pass',()=>{
  const {l,hits}=link();
  l.feed(sig(true),0);l.feed(sig(false),400);l.feed(sig(true),4300);l.feed(sig(false),4370);l.feed(sig(true),8600);l.feed(sig(false),8670);
  assert.deepEqual(hits.map(h=>h.at),[400,4370,8670]);
});

test('"switches on" and "switches off" count only that change; a pin with no lane never counts; RI and DCD can be lanes',()=>{
  const on=link({edge:'on',lanes:[0,-1,2,3]});
  on.l.feed(sig(),0);on.l.feed(sig(true,true,true,false),1000);on.l.feed(sig(false,false,false,true),2000);
  assert.deepEqual(on.hits.map(h=>[h.pin,h.lane]),[['cts',0],['dcd',2],['ri',3]]);
  const off=link({edge:'off'});
  off.l.feed(sig(),0);off.l.feed(sig(true),1000);off.l.feed(sig(false),1100);
  assert.deepEqual(off.hits.map(h=>h.at),[1100]);
});

test('nothing counts while not connected, and a new connection reads every pin afresh',()=>{
  const l=SL.createLink({now:()=>0}),hits: unknown[]=[];l.on((e: {type:string})=>e.type==='hit'&&hits.push(e));
  l.feed(sig(true),0);assert.equal(hits.length,0);assert.equal(l.readings,0);
  let st: boolean[]=[];l.onStatus((v: boolean)=>st.push(v));
  l.setConnected(true);l.feed(sig(),0);l.feed(sig(true),500);assert.equal(hits.length,1);
  l.setConnected(false);l.setConnected(true);l.feed(sig(true),900);assert.equal(hits.length,1,'the first reading after connecting is its rest');
  assert.deepEqual(st,[true,false,true]);
});

test('the virtual sensors pass a car on every pin with a lane, a lap apart, briefly on',()=>{
  let t=0;const sim=Sim.createSim({lanes:[0,1,-1,-1],now:()=>t});
  const l=SL.createLink({now:()=>t}),hits: {lane:number;at:number}[]=[];l.on((e: {type:string;lane:number;at:number})=>e.type==='hit'&&hits.push({lane:e.lane,at:e.at}));
  l.setConnected(true);
  for(t=0;t<=20000;t+=2)l.feed(sim.signals(t),t);
  const lane0=hits.filter(h=>h.lane===0),lane1=hits.filter(h=>h.lane===1);
  assert.ok(lane0.length>=4&&lane1.length>=4,'several laps on both lanes');
  assert.ok(hits.every(h=>h.lane<2),'no car on the pins without a lane');
  const gaps=lane0.slice(1).map((h,i)=>h.at-lane0[i].at);
  assert.ok(gaps.every(g=>g>4000&&g<4700),'lap times near the car\'s own pace: '+gaps.join(','));
});

test('the virtual port behaves as a Web Serial port: closed ports refuse to be read',async()=>{
  const p=Sim.createSim().asPort();
  await assert.rejects(()=>p.getSignals());
  await p.open();await p.setSignals({dataTerminalReady:false});
  const s=await p.getSignals();assert.deepEqual(Object.keys(s).sort(),['clearToSend','dataCarrierDetect','dataSetReady','ringIndicator']);
  assert.deepEqual(p.getInfo(),{virtual:true});
  await p.close();await assert.rejects(()=>p.getSignals());
});

test('in a race, a counted change is the crossing of its lane: laps and lap times come from the pin times',()=>{
  const r=createRace({type:'race',laps:3,minLap:1000,entries:[{lane:0},{lane:1}]});r.start(0);
  const {l}=link();
  // (the race screen's binding: a hit crosses the car of its lane)
  l.on((e: {type:string;lane:number;at:number})=>{if(e.type!=='hit')return;const i=r.cars.findIndex((c: {lane:number})=>c.lane===e.lane);if(i>=0)r.cross(i,e.at);});
  l.feed(sig(),0);
  for(const [t,cts,dsr] of [[1500,true,false],[1570,false,false],[1700,false,true],[1760,false,false],[4800,true,false],[4870,false,false],[5100,false,true],[5160,false,false],[9050,true,false]] as [number,boolean,boolean][])l.feed(sig(cts,dsr),t);
  assert.deepEqual(r.cars[0].laps,[1500,3300,4250]);
  assert.deepEqual(r.cars[1].laps,[1700,3400]);
  assert.equal(r.cars[0].done,true);
});

test('the virtual sensors follow a lane changed while connected: the car moves to its new pin',()=>{
  let lanes=[0,-1,-1,-1];const sim=Sim.createSim({lanes:()=>lanes,now:()=>0});
  const seen=new Set<string>();
  for(let t=0;t<=6000;t+=2){const s=sim.signals(t);for(const k of Object.keys(s))if((s as Record<string,boolean>)[k])seen.add(k);}
  assert.deepEqual([...seen],['clearToSend']);
  lanes=[-1,-1,0,-1];seen.clear();
  for(let t=6002;t<=12000;t+=2){const s=sim.signals(t);for(const k of Object.keys(s))if((s as Record<string,boolean>)[k])seen.add(k);}
  assert.deepEqual([...seen],['dataCarrierDetect']);
});
