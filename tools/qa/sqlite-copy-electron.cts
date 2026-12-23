// Real Electron runtime, isolated fixture; optionally load storage from an ASAR.
const { app } = require('electron');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '../..');
const Client = require(path.join(root, 'main', 'sqlite-client.js'));
const out = path.resolve(__dirname, '../../../outputs/sqlite-conversion');
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(out, 'runtime-'));
require('./file-diagnostics.cts')(path.join(dir,'diagnostics.log'),()=>app.exit(1));
app.setPath('userData', path.join(dir, 'profile')); app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const client = new Client(), writer = new Client(), reopened = new Client();
  try {
    const source = path.join(dir, 'copy.json'), destination = path.join(dir, 'bundle');
    fs.writeFileSync(source, JSON.stringify({ version: 1, drivers: [{ id: 'd', name: 'Runtime', custom: { club: 'SlotForge' } }], slotcars:[{id:'car',model:'Runtime car'}], sessions: [], laps: [] }));
    const report = await client.migrate(source, destination);
    await client.open(destination);
    assert.equal((await client.field('drivers', 'd', ['custom', 'club'])).value, 'SlotForge');
    assert.equal((await client.get('drivers', 'd')).value.name, 'Runtime');
    await client.close();
    const work = path.join(dir, 'working');
    await writer.forkCopy(destination, work); await writer.openWorking(work);
    const Repository=require(path.join(root,'main', 'sqlite-repository.js')),repository=new Repository(writer);
    await repository.update('drivers','d',{name:'Updated runtime'},{commandId:'edit-driver',expectedRevision:0});
    const command = { id: 'runtime-finalize', type: 'finalizeSession', session: { setupName: 'Runtime test', standings: [] },
      laps: [{ carId:'car',driverId: 'd',lane:1,lapNumber:1,time: 10000 }] };
    const result = await writer.command(command);
    await writer.close();
    await reopened.openWorking(work);
    assert.deepEqual(await reopened.command(command), result);
    assert.equal((await reopened.sessionLaps(result.sessionId)).length, 1);
    assert.equal((await reopened.changes()).length, 2);
    assert.equal((await reopened.get('drivers','d')).value.name,'Updated runtime');
    const compat=new(require(path.join(root,'main', 'compatibility-read')).SqliteCompatibilityReads)(reopened);
    const appRecords=new(require(path.join(root,'main', 'sqlite-app-repository')))(reopened);
    const appTrack=await appRecords.add('tracks',{name:'Packaged editor track',lanes:2});
    assert.equal((await appRecords.update('tracks',appTrack.id,{name:'Edited packaged track'})).name,'Edited packaged track');
    await appRecords.remove('tracks',appTrack.id);assert.equal(await appRecords.get('tracks',appTrack.id),null);
    assert.equal((await compat.list('drivers'))[0].name,'Updated runtime');assert.equal((await compat.choices('drivers'))[0].id,'d');assert.equal(await compat.linkedLaps('drivers','d'),1);
    const catalogue=await reopened.catalogue('drivers',{limit:1,search:'updated'});
    assert.equal(catalogue.items[0].record.name,'Updated runtime');assert.equal(catalogue.next,null);
    assert.equal((await reopened.historyPage('racing')).sessions.items.length,1);
    assert.equal((await reopened.historySession('racing',result.sessionId)).laps.length,1);
    assert.equal((await reopened.carStatistics('car')).sessions,1);
    const dashboard=await reopened.homeStatistics({trackId:'',now:new Date().toISOString(),driverIds:[],grid:[],boards:[{key:'glance',count:5,period:'all',scope:'all'}]});
    assert.equal(dashboard.cards.glance.glance.laps,1);
    const raceInputs=await reopened.raceInputs({trackId:'',setup:{sessionType:'race'},rows:[{driverId:'d',carId:'car'}],championship:false});
    assert.equal(raceInputs.collections.drivers[0].name,'Updated runtime');assert.equal(raceInputs.collections.laps.length,0);
    assert.equal(await reopened.raceSeason({tag:{id:'missing',kind:'race'},people:[]}),null);
    assert.deepEqual(await reopened.raceCharts(['missing']),[]);
    const references=await reopened.referencePage('drivers',{limit:1});
    assert.equal(references.items[0].name,'Updated runtime');
    assert.equal((await reopened.referenceDetails('drivers',['d'],references.revision))[0].name,'Updated runtime');
    const workingRepo=new Repository(reopened);
    const profile=await workingRepo.add('resourcesystems',{name:'Packaged supplies',owner:'car',scope:'event',tyres:{M:3}},{commandId:'packaged-resources'});
    const ResourceStore=require(path.join(root,'resource-store')),Backend=require(path.join(root,'resource-backends')).SqliteResources;
    const resources=new ResourceStore(null,{backend:new Backend(workingRepo)});
    const resource=await resources.begin(profile.recordId,{runId:'packaged-run'});
    await resources.save({v:1,race:{resources:resource},eng:{v:1}});
    assert.equal((await resources.read()).checkpoint.race.resources.runId,'packaged-run');
    await resources.clear();assert.equal((await resources.read()).checkpoint,null);
    const Life=require(path.join(root,'main', 'storage-lifecycle')),lifecycle=await new Life.StorageLifecycle(new Life.SqliteLifecycleBackend(reopened)).initialize();
    await lifecycle.updateSettings({theme:'light',packagedLifecycle:true});
    await lifecycle.saveResume({v:1,race:{name:'Packaged ordinary race'},eng:{v:1,laps:[10,11]}});
    assert.equal((await lifecycle.resume()).race.name,'Packaged ordinary race');
    assert.equal((await lifecycle.diagnostics()).backend,'sqlite');
    const bulkFile=path.join(dir,'legacy-backup.json');await reopened.exportLegacy(bulkFile);assert.equal(JSON.parse(fs.readFileSync(bulkFile)).data.drivers[0].name,'Updated runtime');
    const snapshot=path.join(dir,'native-backup'),restore=path.join(dir,'native-restore');await reopened.backupSnapshot(snapshot);await reopened.restoreSnapshot(snapshot,restore);
    const restoredClient=new Client();try{await restoredClient.openWorking(restore);assert.equal((await restoredClient.get('drivers','d')).value.name,'Updated runtime');const restoredLife=await new Life.StorageLifecycle(new Life.SqliteLifecycleBackend(restoredClient)).initialize();assert.equal(restoredLife.settings().packagedLifecycle,true);assert.equal((await restoredLife.resume()).race.name,'Packaged ordinary race');await restoredLife.shutdown();}finally{await restoredClient.close();}
    await lifecycle.shutdown();
    const activeProfile=path.join(dir,'activation-profile');fs.mkdirSync(activeProfile);fs.copyFileSync(source,path.join(activeProfile,'slotforge-stage.json'));
    const Activation=require(path.join(root,'main', 'storage-activation'));Activation.request(activeProfile);const selection=await Activation.startup(activeProfile);
    const activated=await require(path.join(root,'main', 'sqlite-runtime')).open(selection.directory,{profileRoot:activeProfile});
    try{
      assert.equal((await activated.records.get('drivers','d')).name,'Runtime');await activated.records.update('drivers','d',{name:'Activated in ASAR'});
      const intent={id:'packaged-editor-retry',scope:await activated.records.editorScope(),operation:'add',args:['drivers',{name:'Packaged retry'}]};
      const first=await activated.records.editorSave(intent),again=await activated.records.editorSave(intent);
      assert.equal(first.value.id,again.value.id);assert.equal((await activated.records.list('drivers')).filter((d: { name: string })=>d.name==='Packaged retry').length,1);
    }finally{await activated.lifecycle.shutdown();}
    // Verify repair modules and schema preflight from the packaged dependency graph.
    const {WorkingStore}=require(path.join(root,'main', 'sqlite-working'));
    let repaired=new WorkingStore(path.join(selection.directory,'working'));
    repaired.db.exec('DROP TABLE home_totals; DROP TABLE car_stat_totals; DROP TABLE history_details');repaired.close();
    repaired=new WorkingStore(path.join(selection.directory,'working'));
    assert.equal(repaired.statement('PRAGMA integrity_check').get().integrity_check,'ok');
    repaired.db.exec('DROP TABLE field_versions');repaired.close();
    assert.throws(()=>new WorkingStore(path.join(selection.directory,'working')),(e: { code?: unknown })=>e.code==='STORAGE_STRUCTURE_INVALID');
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify({ passed: true, root, versions: process.versions, report }, null, 2));
    console.log('SQLITE ELECTRON COPY, WRITE ADAPTERS AND DELIVERY ACKNOWLEDGEMENTS PASS: ' + root); app.exit(0);
  } catch (error) { console.error(error); await Promise.all([client.cancel(), writer.cancel(), reopened.cancel()]); app.exit(1); }
});
