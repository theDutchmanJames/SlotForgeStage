// The plugin path uses the same level decoder and race actions as real hardware.
const assert=require('node:assert/strict'),C=require('../renderer/timingplugin'),P=require('../renderer/digitalinputs'),PR=require('../renderer/linkrace'),E=require('../renderer/engine');
const tick=()=>new Promise(r=>setImmediate(r));
function config(extra={}){return C.sensorConfig(C.config({id:'example.simulated-timing',...extra}));}
(async()=>{
 // a car standing on a shared lap input or on a separate pit input is in the pits (it serves a penalty); a disconnect pauses the race
 for(const separate of [false,true]){
  const c=config({pitMode:separate?'separate':'shared'}),l=P.createLink({config:c});let at=0;
  const r=E.createRace({type:'race',laps:50,entries:[{lane:0},{lane:1}],pitHold:1000});r.start(0);l.setConnected(true);let disconnected=0;
  const bind=PR.bind({link:l,pitMs:1000,setup:{},cars:()=>r.cars,phase:()=>r.status,lights:()=>0,flag:()=>r.flag,crossCar:(i: number,t: number)=>r.cross(i,t),holdCar:(i: number,t: number)=>r.block(i,t,true),blockCar:(i: number,t: number)=>r.block(i,t,true),unblockCar:(i: number,t: number)=>r.unblock(i,t),trackcall:()=>{},acquire:async()=>({lease:1}),release:async()=>{},outputs:async()=>{},onDisconnected:()=>{disconnected++;r.pause(at);}});await tick();
  const input=separate?c.pit[0]:c.lap[0];const f=(time: number,value: number)=>{at=time;l.feed({key:P.key(input.address),at,value});l.tick(at);r.tick(at);};
  f(0,0);f(1000,1);for(at=1100;at<=3500;at+=100){l.tick(at);r.tick(at);}
  assert(r.cars[0].blockAt!==null,'the car stands in the pits');assert(r.cars[0].pit,'the stop started after the pit hold time');
  f(4000,0);assert.equal(r.cars[0].pits.length,1);assert.equal(r.cars[0].blockAt,null);assert.equal(r.cars[0].laps.length,separate?0:1);
  l.setConnected(false);assert.equal(disconnected,1);assert.equal(r.status,'paused');bind.off();
 }
 const opts={type:'race',laps:50,minLap:800,skipFirst:true,entries:[{lane:0},{lane:1}],pitHold:1000,yellow:{target:15000,points:1},penalty:E.penaltyConfig({everyPoints:1,everySeconds:2})};
 const r=E.createRace(opts),direct=E.createRace(opts),c=config({pitMode:'none',lapMap:[1,0,2,3,4,5,6,7]}),link=P.createLink({config:c});r.start(0);direct.start(0);link.setConnected(true);
 for(let i=0;i<2;i++)link.feed({key:P.key(c.lap[i].address),value:0,at:0});
 const bind=PR.bind({link,pitMs:1000,setup:{},cars:()=>r.cars,phase:()=>r.status,lights:()=>0,flag:()=>r.flag,crossCar:(i: number,t: number)=>r.cross(i,t),unblockCar:()=>{},trackcall:()=>{},acquire:async()=>({lease:1}),release:async()=>{},outputs:async()=>{}});await tick();
 const both=(fn: (x: SF.Race) => void)=>{fn(r);fn(direct);};
 for(const [lane,at] of [[0,1000],[1,1500],[0,11000],[0,11100],[1,12000],[0,21000],[1,23000],[0,32000],[1,34000],[0,46000],[1,47000],[0,57000]]){
  if(at===32000)both((x: SF.Race)=>x.setFlag('yellow',30000));
  if(at===46000){both((x: SF.Race)=>x.setFlag('red',40000));both((x: SF.Race)=>x.setFlag('red',43000));}
  link.feed({key:P.key(c.lap[lane].address),value:1,at});direct.cross(lane,at);link.feed({key:P.key(c.lap[lane].address),value:0,at:at+10});
 }
 both((x: SF.Race)=>x.addPoints(0,2,58000,'director'));
 assert.deepEqual(r.cars,direct.cars,'mapped plugin inputs preserve all engine effects');assert.deepEqual(r.events,direct.events);assert(r.cars[0].invalid.length>0);assert(r.penMs(r.cars[0])>0);assert.equal(r.cars[0].laps.length,5,'formation and minimum lap are preserved');
 const snap=r.snapshot(60000),restored=E.createRace(opts);assert(restored.restore(snap),'existing race checkpoint format remains usable');bind.off();
 console.log('PLUGIN TIMING RACE PASSED: mapped lanes, formation/minimum laps, penalties, flags, checkpoint, pit stops on shared and separate inputs.');
})().catch(e=>{console.error(e);process.exitCode=1;});
