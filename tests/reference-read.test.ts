'use strict';
const tidy = require('./tidy.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const Database=require('../main/db'),Repository=require('../main/data-repository'),Client=require('../main/sqlite-client'),{migrateCopy}=require('../main/sqlite-migration'),{forkCopy,WorkingStore}=require('../main/sqlite-working');
/** A page of references (referencePage of the repository and the working store): the records and the cursor of the next page. */
interface RefTestPage { items: SF.RecordBase[]; next: unknown }
const R=require('../main/reference-read'),media='data:image/png;base64,'+Buffer.alloc(32768,7).toString('base64');
function fixture(t: import('node:test').TestContext){const dir=tidy(fs.mkdtempSync(path.join(os.tmpdir(),'timing-references-'))),db=new Database(path.join(dir,'source.json'));
 db.data.drivers=Array.from({length:425},(_,i)=>({id:'d'+i,name:'Driver '+i,raceClass:'gt3',avatar:media,custom:{club:'private'},unknown:'keep'}));
 db.data.tracks=[{id:'t',name:'Circuit',lanes:2,timedFt:'660',beamRoles:['stage','finish'],stagingMm:2,shutdownMm:5,notes:'complete notes',picture:media,trackDesign:{artwork:media,lanes:[{points:[[0,0],[1,1]]}],tuning:{speed:1}}}];
 db.data.slotcars=[{id:'c',brand:'Car',raceClass:'gt3',serviceInterval:100,lapsDriven:90,picture:media,extraPictures:[media]},{id:'empty'},{id:'null'}];
 db.data.teams=[{id:'team',name:'Team',drivers:['d1','d2'],raceClass:'gt3',picture:media}];
 db.data.layouts=[{id:'layout',name:'Layout',laneColors:[{bg:'#ff0000'}],widgets:[{picture:media}]}];db.data.audiosets=[{id:'audio',name:'Audio',calls:{lap:{sound:'data:audio/wav;base64,'+Buffer.alloc(100000).toString('base64')}}}];db.data.imagesets=[{id:'image',name:'Flags',kind:'flag',images:{green:media}}];db.saveNow();
 const copy=path.join(dir,'copy'),work=path.join(dir,'work');migrateCopy({source:db.file,destination:copy});forkCopy(copy,work);const store=new WorkingStore(work),repo=new Repository(db);
 t.after(async()=>{store.close();await db.writesIdle();fs.rmSync(dir,{recursive:true,force:true});});return {db,store,repo,work};
}
test('reference pages preserve all choices and relevant metadata with JSON/SQLite parity and no embedded media',(t: import('node:test').TestContext)=>{
 const {db,repo,store}=fixture(t);
 for(const entity of R.ENTITIES){const a=repo.referencePage(entity),b=store.referencePage(entity);assert.deepEqual(a.items,b.items);assert.ok(!JSON.stringify(b).includes('base64'));assert.ok(!JSON.stringify(b).includes('configuration'));
 }
 for(const reader of [repo,store]){const ids=[];let cursor=null;do{const p: RefTestPage=reader.referencePage('drivers',{cursor,limit:173});ids.push(...p.items.map(x=>x.id));cursor=p.next;}while(cursor);assert.deepEqual(ids,db.data.drivers.map((x: SF.Driver)=>x.id));}
 const refs=repo.referencePage('drivers');assert.ok(Buffer.byteLength(JSON.stringify(refs))<Buffer.byteLength(JSON.stringify(db.data.drivers))/100);
 assert.equal(store.referencePage('slotcars').items[0].brand,'Car');assert.deepEqual(store.referencePage('tracks').items[0].beamRoles,['stage','finish']);assert.equal(store.referencePage('drivers').items[0].raceClass,'gt3');
});
test('a page is detached from the store; stale cursors, invalid entities and oversized requests fail closed',(t: import('node:test').TestContext)=>{
 const {db,repo,store}=fixture(t);
 for(const reader of [repo,store]){
  const full=reader.referencePage('tracks').items;assert.equal(full[0].name,'Circuit');
  full[0].beamRoles[0]=999;assert.equal(reader.referencePage('tracks').items[0].beamRoles[0],'stage');
  assert.throws(()=>reader.referencePage('sessions'),/Unsupported/);assert.throws(()=>reader.referencePage('drivers',{limit:201}),/Invalid/);
 }
 const p=repo.referencePage('drivers');db.update('drivers','d0',{name:'Changed'});assert.throws(()=>repo.referencePage('drivers',{cursor:p.next}),{code:'CATALOGUE_CHANGED'});
 const q=store.referencePage('drivers');store.command({id:'edit',type:'updateRecord',entity:'drivers',recordId:'d0',expectedRevision:0,patch:{name:'Changed'}});assert.throws(()=>store.referencePage('drivers',{cursor:q.next}),{code:'CATALOGUE_CHANGED'});
 assert.throws(()=>store.referencePage('teams',{cursor:q.next}),/Invalid/);
});
test('SQLite reference queries read only projected leaves and never get full records or blobs',(t: import('node:test').TestContext)=>{
 const {store}=fixture(t);store.get=store.asset=()=>{throw Error('Broad read');};for(const e of R.ENTITIES)assert.ok(store.referencePage(e).items.length);
});
test('the worker gives the reference metadata without the artwork',async (t: import('node:test').TestContext)=>{
 const {work}=fixture(t),client=new Client();try{await client.openWorking(work);const p=await client.referencePage('tracks');assert.equal(p.items[0].trackDesign,undefined);assert.deepEqual(p.items[0].beamRoles,['stage','finish']);}finally{await client.close();}
});
function helpers(api: unknown){const source=fs.readFileSync(path.join(__dirname,'../renderer/app.js'),'utf8'),context=vm.createContext({api});vm.runInContext(source.slice(source.search(/const REFERENCE_ENTITIES\s*=/),source.search(/const DEFAULT_NAME\s*=/)),context);return context;}
test('renderer loads every page and retries stale reads without duplicating records',async()=>{
 let calls=0;const c=helpers({referencePage:async(_e: string,{cursor}: { cursor?: unknown })=>{calls++;if(calls===2)throw Error('The catalogue changed. Refresh the list before continuing.');return cursor?{items:[{id:'2'}],revision:'new',next:null}:{items:[{id:'1'}],revision:'new',next:{ordinal:0}};}});
 assert.equal(JSON.stringify(await vm.runInContext("readReferenceSet('drivers')",c)),JSON.stringify({items:[{id:'1'},{id:'2'}],revision:'new'}));assert.equal(calls,4);
});
test('legacy adapters and non-reference collections retain their complete data',async()=>{
 const c=helpers({list:async()=>[{id:'x',unknown:42}]});assert.equal(JSON.stringify(await vm.runInContext("referenceList('sessions')",c)),'[{"id":"x","unknown":42}]');
});
