const assert=require('node:assert/strict'),path=require('node:path'),{fork}=require('node:child_process');
const Rules=require('../renderer/ruleplugin'),P=require('../main/pluginpackage'),{Store}=require('../main/pluginstore'),{Runtime}=require('../main/pluginruntime'),{RuleHost}=require('../main/pluginrulehost'),{make}=require('../tools/fixtures/rule-plugin.cjs');
const pack=P.validate(make());assert.deepEqual(P.validate(pack),pack);
const old=make();delete old.manifest.rules;assert(!Object.hasOwn(P.validate(old).manifest,'rules'));
for(const v of [{x:1},{points:{var:'constructor'}},{fuelMultiplier:NaN},{points:{op:'eval',args:[]}},{points:{op:'add',args:[1]}}])assert.throws(()=>Rules.plan(v));
let deep: number | { op: string; args: unknown[] }=1;for(let i=0;i<10;i++)deep={op:'add',args:[deep,1]};assert.throws(()=>Rules.plan({points:deep}));
assert.equal(Rules.evaluate(Rules.expression({op:'div',args:[1,0]}),{}),0);
assert.equal(Rules.evaluate(Rules.expression({op:'mul',args:[1e9,1e9]}),{}),1e9);
const snap=(plan: unknown)=>Rules.snapshot({api:1,id:pack.manifest.id,name:'Test rules',version:'1.0.0',digest:'a'.repeat(64),settings:{},plan});
const rules=snap({points:{op:'mul',args:[{var:'lap'},2]}});assert(Object.isFrozen(rules.plan));
const DB=require('../main/db'),Transfer=require('../main/transfer');// macOS exposes its temporary directory through /var -> /private/var.
// Use the physical fixture path without weakening plugin symlink protection.
const root=require('./tidy.cjs')(require('node:fs').realpathSync(require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(),'sf-plugin-rules-'))));const db=new DB(path.join(root,'source.json')),dest=new DB(path.join(root,'dest.json'));
const setup=db.add('racesetups',{name:'Rules race',rulePlugin:pack.manifest.id});Transfer.apply(dest,Transfer.collect(db.data,{racesetups:[setup.id]}));assert.equal(dest.data.racesetups.at(-1).rulePlugin,pack.manifest.id);
const launch=(init: { dataDir: string })=>{const c=fork(path.resolve(__dirname,'../main/pluginworker.js'),[],{cwd:init.dataDir,stdio:['ignore','pipe','pipe','ipc']});c.postMessage=(m: unknown)=>c.send(m);return c;};
(async()=>{const store=new Store(path.join(root,'plugins'),'1.99.2'),runtime=new Runtime(store,launch),host=new RuleHost(runtime);try{
 store.install(pack);assert.equal(host.catalog()[0].state,'stopped');await assert.rejects(()=>host.prepare(pack.manifest.id),/Start/);await runtime.start(pack.manifest.id);
 const frozen=await host.prepare(pack.manifest.id);assert.equal(frozen.plan.fuelMultiplier,1.2);assert.equal(frozen.settings.target,10);await runtime.stop(pack.manifest.id);
 assert.deepEqual(await host.prepare(pack.manifest.id,frozen),frozen,'Stopped worker is not required to replay frozen rules');
 const update=make();update.manifest.version='1.0.1';store.install(update);await assert.rejects(()=>host.prepare(pack.manifest.id,frozen),/exact original/);store.rollback(pack.manifest.id);assert.deepEqual(await host.prepare(pack.manifest.id,frozen),frozen);
 const bad=make();bad.manifest.id='test.invalid-rules';bad.files['main.cjs']=Buffer.from('exports.rules=()=>({points:{var:"unknown"}});').toString('base64');store.install(bad);await runtime.start(bad.manifest.id);await assert.rejects(()=>host.prepare(bad.manifest.id),/variable/);
 const hang=make();hang.manifest.id='test.hanging-rules';hang.files['main.cjs']=Buffer.from('exports.rules=()=>new Promise(()=>{});').toString('base64');store.install(hang);await runtime.start(hang.manifest.id);await assert.rejects(()=>host.prepare(hang.manifest.id),/timed out/);
 console.log('PLUGIN RULES PASSED: bounded programs, transfer, worker preflight, dependency checks and deadlines.');
}finally{await runtime.shutdown();}})().catch(e=>{console.error(e);process.exitCode=1;});
