// Behavioural regressions from the October code/integration audit.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const E = require('../renderer/engine');
const Results = require('../renderer/resultsview'), Review = require('../renderer/review'), DB = require('../db');
global.RaceEngine=E;global.Stats=require('../renderer/stats');(global as { Icons?: unknown }).Icons=require('../renderer/icons');
(global as { esc?: unknown }).esc=(s: string | null | undefined)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'} as Record<string, string>)[c]);
let groups = 0;
const test = (name: string, fn: () => void) => { fn(); groups++; console.log('ok ' + name); };
const config = () => ({ type: 'race', laps: 100, entries: [{ lane: 0, driverName: 'Alex' }], penalty: { on: true, mode: 'every', every: 5, seconds: 5, steps: [], rules: null, dq: 0, dqUnserved: false, types: [] } });
const make = () => { const r = E.createRace(config()); r.start(0); r.cars[0].started = true; return r; };
const drive = (r: SF.Race, times: number[]) => { let at = r.cars[0].last; times.forEach((dt: number) => r.cross(0, at += dt)); return at; };
const near = (a: number, b: number) => assert(Math.abs(a - b) < .00001, `${a} != ${b}`);

test('results count unique exclusions and keep unavailable points unavailable', () => {
  const r=make();drive(r,[10000]);r.setInvalid(0,0,true);r.removeLap(0,0,false);r.stop(10001);
  assert.equal(Results.value(r,r.cars[0],'invalid'),1);assert.match(Review.finishHtml(r,{}),/1 lap marked/);
  global.RaceEngine=E;global.Stats=require('../renderer/stats');
  const html=Results.html(r,{summary:['champpoints','none','none','none'],comparison:'none'});
  assert.match(html,/Championship points<\/span><strong>–<\/strong>/);
});
test('starting rules are immutable copies and survive checkpoint and session persistence', () => {
  const cfg=config(),r=E.createRace(cfg),original=r.rulesSnapshot();cfg.penalty.seconds=9;
  const first=r.rulesSnapshot();assert.equal(first.config.penalty.seconds,5);assert(!('entries' in first.config));
  first.config.penalty.seconds=1;assert.deepEqual(r.rulesSnapshot(),original);
  r.start(0);const restored=E.createRace(cfg);restored.restore(r.snapshot(100));assert.deepEqual(restored.rulesSnapshot(),original);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf-rules-'));
  try { const db=new DB(path.join(dir,'db.json'));db.saveSession({rulesSnapshot:original,heatResults:[{heat:1,rulesSnapshot:original}]},[]);
    const result=new DB(db.file).list('sessions')[0];assert.deepEqual(result.rulesSnapshot,original);assert.deepEqual(result.heatResults[0].rulesSnapshot,original);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test('comparison bars preserve real proportions instead of exaggerating small differences',()=>{
  const r=E.createRace({type:'race',laps:10,entries:[{lane:0,driverName:'A'},{lane:1,driverName:'B'}]});r.start(0);r.cross(0,9644);r.cross(1,9851);r.stop(10000);
  const html=Results.html(r,{comparison:'average'}),bars=[...html.matchAll(/<b style="width:([\d.]+)%;margin-left:0%;background/g)].map(m=>Number(m[1]));
  assert.equal(bars.length,2);near(bars[0],9644/9851*100);assert.equal(bars[1],100);
});
console.log(`${groups} AUDIT REPAIR GROUPS PASSED`);
