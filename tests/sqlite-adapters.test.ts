'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const Database = require('../db'), schema = require('../schema');
const { migrateCopy,openCopy } = require('../sqlite-migration');
const { WorkingStore,forkCopy } = require('../sqlite-working');
const Client = require('../sqlite-client'), Repository = require('../sqlite-repository');
const image = 'data:image/png;base64,YWJjZA==';
function data(): any { // any: the legacy database file as JSON: the tests add records of every kind to it
  return {version:1,settings:{theme:'dark',unknown:{keep:true}},drivers:[{id:'d',name:'Driver',picture:image,custom:{club:'A'}}],tracks:[{id:'t',name:'Track'}],
    slotcars:[{id:'c',model:'Car',picture:image,lapsDriven:0,lapsSinceService:0,custom:{club:'A'}}],sessions:[],laps:[],raceclasses:[],
    customFields:{drivers:[{id:'club',type:'text',label:'Club'}],slotcars:[{id:'club',type:'text',label:'Club'}]}};
}
function fixture(t: import('node:test').TestContext,source = data()) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timing-sqlite-adapter-')), copy=path.join(dir,'copy'),work=path.join(dir,'work'),file=path.join(dir,'source.json');
  const stores: { close(): void }[]=[],clients: { close(): Promise<unknown> }[]=[];
  t.after(async()=>{for(const c of clients)await c.close().catch(()=>{});for(const s of stores)s.close();fs.rmSync(dir,{recursive:true,force:true});});
  fs.writeFileSync(file,JSON.stringify(source));migrateCopy({source:file,destination:copy});forkCopy(copy,work);
  return {dir,copy,work,file,store(options?: unknown){const s=new WorkingStore(work,options);stores.push(s);return s;},client(){const c=new Client();clients.push(c);return c;}};
}
function final(id='save') {
  return {id,type:'finalizeSession',session:{setupName:'Test',sessionType:'race',date:'2026-11-03',trackId:'t',trackName:'Track',standings:[{carId:'c',driverId:'d',pos:1,laps:1,total:10000}]},
    laps:[{carId:'c',driverId:'d',trackId:'t',lane:1,lapNumber:1,time:10000,valid:true}]};
}
function all(s: any,table: string) {return s.statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal').all(table).map((r: { id: string })=>s.get(table,r.id,true).value);} // any: a WorkingStore of sqlite-working.js (required untyped)

test('all editable schema collections support add, patch, delete and durable retry', (t: import('node:test').TestContext)=>{
  const s=fixture(t).store();
  for(const entity of Object.keys(schema).filter(k=>!['sessions','laps'].includes(k))) {
    const add={id:'add-'+entity,type:'addRecord',entity,item:{name:'New',unknown:{future:[1,null]},picture:image}};
    const result=s.command(add);assert.deepEqual(s.command(add),result);
    s.command({id:'update-'+entity,type:'updateRecord',entity,recordId:result.recordId,expectedRevision:1,patch:{name:'Changed'}});
    const row=s.get(entity,result.recordId,true).value;assert.equal(row.name,'Changed');assert.equal(row.picture,image);assert.deepEqual(row.unknown,{future:[1,null]});
    s.command({id:'remove-'+entity,type:'removeRecord',entity,recordId:result.recordId,expectedRevision:2});assert.equal(s.get(entity,result.recordId),null);
  }
});

test('small patches do not read or rewrite unrelated media; scalar versions cannot be bypassed', (t: import('node:test').TestContext)=>{
  const s=fixture(t).store();
  s.db.exec("CREATE TEMP TRIGGER protect_assets BEFORE DELETE ON asset_refs BEGIN SELECT RAISE(ABORT,'asset rewritten'); END;");
  s.command({id:'name',type:'updateRecord',entity:'drivers',recordId:'d',expectedRevision:0,patch:{name:'Updated'}});
  s.command({id:'custom',type:'updateRecord',entity:'drivers',recordId:'d',expectedRevision:1,patch:{custom:{club:'B'}}});
  assert.throws(()=>s.command({id:'stale',type:'setCustomValue',entity:'drivers',recordId:'d',fieldId:'club',value:'C',expectedVersion:0}),/version conflict/);
  assert.equal(s.get('drivers','d',true).value.picture,image);
  assert.throws(()=>s.command({id:'stale-record',type:'updateRecord',entity:'drivers',recordId:'d',expectedRevision:0,patch:{name:'Stale'}}),/version conflict/);
});

test('explicit media replacement and unknown nested properties survive reopen', (t: import('node:test').TestContext)=>{
  const f=fixture(t),s=f.store();
  const second='data:image/png;base64,YWJjZGU=';
  s.command({id:'photo',type:'updateRecord',entity:'drivers',recordId:'d',expectedRevision:0,patch:{picture:second,gallery:[{src:image,extra:{flag:true}}]}});s.close();
  const row=f.store().get('drivers','d',true).value;assert.equal(row.picture,second);assert.equal(row.gallery[0].src,image);assert.equal(row.gallery[0].extra.flag,true);
});


test('custom definitions, groups and deletion preserve IDs, other fields and images', (t: import('node:test').TestContext)=>{
  const s=fixture(t).store(),added=s.command({id:'add-field',type:'addCustomDefinition',entity:'drivers',expectedRevision:0,field:{label:'Team',type:'list',options:['Red','Blue'],group:'unknown'}});
  assert.equal(added.field.group,'');s.command({id:'value',type:'setCustomValue',entity:'drivers',recordId:'d',fieldId:added.field.id,value:'Red',expectedVersion:0});
  s.command({id:'group',type:'setCustomGroup',entity:'drivers',fieldId:added.field.id,group:'avatar',expectedRevision:1});
  s.command({id:'remove-field',type:'removeCustomDefinition',entity:'drivers',fieldId:added.field.id,expectedRevision:2});
  const driver=s.get('drivers','d',true).value;assert.deepEqual(driver.custom,{club:'A'});assert.equal(driver.picture,image);
  assert.equal(s.fieldVersion('drivers','d',['custom',added.field.id]),2);
  assert.throws(()=>s.command({id:'stale-definition',type:'setCustomGroup',entity:'drivers',fieldId:'club',group:'avatar',expectedRevision:0}),/revision conflict/);
});

test('service reset, settings and championship awards are versioned and transactional', (t: import('node:test').TestContext)=>{
  const s=fixture(t).store({clock:()=>Date.parse('2026-11-03T12:00:00Z')});
  s.command({id:'reset',type:'resetService',carId:'c',expectedRevision:0});const car=s.get('slotcars','c').value;
  assert.equal(car.servicesDone,1);assert.equal(car.lapsSinceService,0);assert.equal(car.serviceDate,'2026-11-03T12:00:00.000Z');
  s.command({id:'settings',type:'setSettings',patch:{theme:'light'},expectedRevision:0});assert.deepEqual(s.get('@meta','settings').value,{theme:'light',unknown:{keep:true}});
  const a=s.command(final('a')).sessionId,b=s.command(final('b')).sessionId;
  assert.throws(()=>s.command({id:'awards-fail',type:'setChampionshipAwards',edits:[{sessionId:a,expectedRevision:1,champ:{awarded:true}},{sessionId:b,expectedRevision:0,champ:{awarded:true}}]}),/version conflict/);
  assert.equal(s.get('sessions',a).value.champ,undefined);
  s.command({id:'awards',type:'setChampionshipAwards',edits:[{sessionId:a,expectedRevision:1,champ:{awarded:true}},{sessionId:b,expectedRevision:1,champ:{awarded:true}}]});
  assert.equal(s.get('sessions',b).value.champ.awarded,true);
});

for(const type of ['drivers','slotcars','tracks','laps','raceclasses','resourcesystems','multiclasssystems','virtualrivalsystems','layouts','fuelrules']) {
  test('cascade parity with JSON for '+type,async (t: import('node:test').TestContext)=>{
    const source: any=data();source.raceclasses=[{id:'class',name:'GT3'}];source.slotcars[0].raceClass='class';source.drivers[0].raceClass='class';source.drivers[0].virtualRivalSystem='vr'; // any: the legacy database as JSON (see data)
    source.teams=[{id:'team',drivers:['d'],raceClass:'class'}];source.resourcesystems=[{id:'resource'}];source.multiclasssystems=[{id:'multi',classes:[{id:'class'}],driverClasses:[{driverId:'d',classId:'class'}]}];source.virtualrivalsystems=[{id:'vr'}];source.layouts=[{id:'layout'}];source.fuelrules=[{id:'fuel',paceTrack:'t',paceSource:'track'}];
    source.racesetups=[{id:'setup',track:'t',resourceSystem:'resource',multiClass:'multi',layout:'layout',layout2:'layout',fuelRules:'fuel'}];source.championships=[{id:'champ',rounds:[{track:'t',picture:image}],roster:[{driver:'d',team:'team'}]}];
    const f=fixture(t,source),legacy=new Database(path.join(f.dir,'legacy.json'));legacy.replaceAll(source);const sql=f.store();
    const command=final();const sid=sql.command(command).sessionId;await legacy.saveSessionAsync(command.session,command.laps);
    const lap=sql.sessionLaps(sid)[0].id;
    const ids={drivers:'d',slotcars:'c',tracks:'t',laps:lap,raceclasses:'class',resourcesystems:'resource',multiclasssystems:'multi',virtualrivalsystems:'vr',layouts:'layout',fuelrules:'fuel'};
    sql.command({id:'remove',type:'removeRecord',entity:type,recordId:(ids as Record<string, string>)[type],expectedRevision:type==='laps'?1:type==='slotcars'?1:0});
    legacy.remove(type,type==='laps'?legacy.data.laps[0].id:(ids as Record<string, string>)[type]);await legacy.saved();
    for(const entity of ['racesetups','teams','championships','multiclasssystems']) {
      const actual=all(sql,entity),expected=legacy.data[entity];
      for(const row of actual) {const other=expected.find((r: Record<string, unknown>)=>r.id===row.id);for(const key of Object.keys(row))assert.deepEqual(row[key],other?.[key],entity+'/'+key);}
      assert.equal(actual.length,expected.length,entity);
    }
    if(type!=='slotcars'){for(const key of ['lapsDriven','lapsSinceService'])assert.equal(sql.field('slotcars','c',[key]).value,legacy.data.slotcars[0][key]);}
    assert.equal(sql.page('laps').length,legacy.data.laps.length);assert.equal(sql.page('sessions').length,legacy.data.sessions.length);
    await legacy.writesIdle();
  });
}

test('cascade failure rolls back deleted records, counters and references', (t: import('node:test').TestContext)=>{
  const s=fixture(t).store();s.command(final());s.checkpoint=(stage: string)=>{if(stage==='cascade-written')throw Error('injected failure');};
  assert.throws(()=>s.command({id:'delete',type:'removeRecord',entity:'drivers',recordId:'d',expectedRevision:0}),/injected/);
  assert.ok(s.get('drivers','d'));assert.equal(s.page('laps').length,1);assert.equal(s.field('slotcars','c',['lapsDriven']).value,1);
  assert.equal(s.receipt('delete'),null);
});


test('working schema upgrades atomically from format 1 without touching recovery copies',(t: import('node:test').TestContext)=>{
  const f=fixture(t),file=path.join(f.work,'working.sqlite');const db=new DatabaseSync(file);
  assert.equal(db.prepare("SELECT value FROM info WHERE key='workingFormat'").get().value,'1');db.close();
  const s=f.store();assert.equal(s.statement("SELECT value FROM info WHERE key='workingFormat'").get().value,'6');
  const copy=openCopy(f.copy);try{assert.equal(copy.statement("SELECT value FROM info WHERE key='workingFormat'").get(),undefined);}finally{copy.close();}
});


test('simultaneous first opens serialize the working-schema upgrade',async (t: import('node:test').TestContext)=>{
  const f=fixture(t),a=f.client(),b=f.client();await Promise.all([a.openWorking(f.work),b.openWorking(f.work)]);
  assert.equal((await a.get('drivers','d')).value.name,'Driver');assert.equal((await b.get('drivers','d')).value.name,'Driver');
});

test('custom-definition deletion tolerates legacy null custom containers',(t: import('node:test').TestContext)=>{
  const source: any=data();source.drivers[0].custom=null;const s=fixture(t,source).store(); // any: the legacy database as JSON (see data)
  s.command({id:'remove',type:'removeCustomDefinition',entity:'drivers',fieldId:'club',expectedRevision:0});
  assert.equal(s.get('drivers','d').value.custom,null);assert.equal(s.get('drivers','d',true).value.picture,image);
});

test('track deletion removes all laps of deleted sessions even in inconsistent old history',(t: import('node:test').TestContext)=>{
  const source=data();source.sessions=[{id:'old',trackId:'t'}];source.slotcars[0].lapsDriven=2;source.slotcars[0].lapsSinceService=2;
  source.laps=[{id:'a',sessionId:'old',trackId:'t',carId:'c',time:10000},{id:'b',sessionId:'old',trackId:'other',carId:'c',time:10001}];
  const s=fixture(t,source).store();s.command({id:'remove',type:'removeRecord',entity:'tracks',recordId:'t',expectedRevision:0});
  assert.equal(s.page('laps').length,0);assert.equal(s.page('sessions').length,0);assert.equal(s.field('slotcars','c',['lapsDriven']).value,0);
});

test('recovery adapters retain resource balances and reject stale checkpoints',async (t: import('node:test').TestContext)=>{
  const source: any=data();source.resourcesystems=[{id:'p',name:'Supply',owner:'car',scope:'event',tyres:{M:3}}]; // any: the legacy database as JSON (see data)
  const f=fixture(t,source),c=f.client();await c.openWorking(f.work);const r=new Repository(c),R=require('../renderer/resources');
  const begin=await r.beginResources('p',{runId:'run'});R.spend(begin.state,{carId:'c'},0,{'tyre:M':1},'Start');
  const snapshot={v:1,race:{resources:begin.state},eng:{v:1}};
  await r.checkpoint(snapshot,{commandId:'checkpoint',expectedRevision:begin.revision});
  await assert.rejects(r.checkpoint(snapshot,{commandId:'stale',expectedRevision:begin.revision}),/version conflict/);
  await assert.rejects(r.beginResources('p',{runId:'other'}),/unfinished/);
  await r.clearResources('run',{commandId:'clear',expectedRevision:1});
  const saved=await r.resources();assert.equal(saved.ledger.checkpoint,null);assert.equal(saved.ledger.history.length,1);
});



test('malformed working format 2 fails closed before accepting writes',(t: import('node:test').TestContext)=>{
  const f=fixture(t),s=f.store();s.close();const db=new DatabaseSync(path.join(f.work,'working.sqlite'));db.exec('DROP TABLE command_receipts');db.close();
  assert.throws(()=>f.store(),(error: NodeJS.ErrnoException)=>error.code==='STORAGE_STRUCTURE_INVALID'&&error.message.includes('command_receipts'));
});

test('bulk history deletion writes counters once per car rather than once per lap',(t: import('node:test').TestContext)=>{
  const s=fixture(t).store(),command: any=final();command.laps=Array.from({length:500},(_,i)=>({carId:'c',driverId:'d',trackId:'t',time:10000,lapNumber:i+1}));s.command(command); // any: the command of final(), given 500 laps of another shape
  s.db.exec(`CREATE TEMP TABLE counter_writes(n INTEGER); INSERT INTO counter_writes VALUES(0);
    CREATE TEMP TRIGGER count_counters AFTER UPDATE ON fields WHEN NEW.entity='slotcars' AND NEW.path IN ('["lapsDriven"]','["lapsSinceService"]') BEGIN UPDATE counter_writes SET n=n+1; END;`);
  s.command({id:'delete-driver',type:'removeRecord',entity:'drivers',recordId:'d',expectedRevision:0});
  assert.equal(s.field('slotcars','c',['lapsDriven']).value,0);assert.equal(s.statement('SELECT n FROM counter_writes').get().n,2);
});



