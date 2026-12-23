'use strict';
const tidy = require('./tidy.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite'),{migrateCopy}=require('../main/sqlite-migration'),{WorkingStore,forkCopy}=require('../main/sqlite-working'),{SqliteStore}=require('../main/sqlite-store'),Structure=require('../main/sqlite-structure');
/** a row as node:sqlite reads it */
type HardRow = Record<string, import('node:sqlite').SQLOutputValue>;
/** the working store (sqlite-working.ts WorkingStore) as these tests use it */
interface HardStore {
  db: import('node:sqlite').DatabaseSync;
  statement(sql: string): { all(): HardRow[]; get(): HardRow };
  command(command: Record<string, unknown>): unknown;
  editorScope(): unknown;
  revision(entity: string, id: string): number;
  get(entity: string, id: string, full?: boolean): { value: Record<string, unknown> };
  close(): void;
}
/** the test database of fixture() below */
interface HardFixture {
  dir: string;
  work: string;
  file: string;
  open(options?: { checkpoint?: (name: string) => void }): HardStore;
}
function fixture(t: import('node:test').TestContext){
 const dir=tidy(fs.mkdtempSync(path.join(os.tmpdir(),'sf-hardening-'))),source=path.join(dir,'source.json'),work=path.join(dir,'working');
 const original=Buffer.from(JSON.stringify({version:1,drivers:[{id:'d',name:'Driver',avatar:'data:image/png;base64,YWJj\nZA=='}],tracks:[{id:'t',name:'Track',length:20}],slotcars:[{id:'c',model:'Car'}],sessions:[{id:'s',date:'2026-11-01',standings:[{driverId:'d',carId:'c'}]}],laps:[{id:'l',sessionId:'s',driverId:'d',carId:'c',trackId:'t',lane:1,time:1200,valid:true}]}));fs.writeFileSync(source,original);
 migrateCopy({source,destination:path.join(dir,'copy')});forkCopy(path.join(dir,'copy'),work);const stores: HardStore[]=[];
 const f: HardFixture={dir,work,file:path.join(work,'working.sqlite'),open(options?: { checkpoint?: (name: string) => void }){const s=new WorkingStore(work,options);stores.push(s);return s;}};f.open().close();
 t.after(()=>{for(const s of stores)s.close();assert.deepEqual(fs.readFileSync(source),original);fs.rmSync(dir,{recursive:true,force:true});});return f;
}
function damage(f: HardFixture,sql: string){const db=new DatabaseSync(f.file);try{db.exec('PRAGMA foreign_keys=OFF; '+sql);}finally{db.close();}}
function refused(f: HardFixture,detail: string){const bytes=fs.readFileSync(f.file);for(const open of [()=>f.open(),()=>new SqliteStore(f.file)])assert.throws(open,(e: NodeJS.ErrnoException)=>e.code==='STORAGE_STRUCTURE_INVALID'&&e.message.includes(detail));assert.deepEqual(fs.readFileSync(f.file),bytes);}
for(const name of Object.keys({...Structure.base,...Structure.working,...Structure.media,...Structure.finalization}))test('missing authoritative '+name+' is refused before any repair or opening writes',(t: import('node:test').TestContext)=>{
 const f=fixture(t);damage(f,'DROP INDEX lap_session; DROP TABLE '+name);refused(f,name);
 const db=new DatabaseSync(f.file,{readOnly:true});try{assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='lap_session'").get(),undefined);}finally{db.close();}
});
for(const [table,column]of [['fields','json'],['command_receipts','fingerprint'],['asset_refs','original']])test('missing required column '+table+'.'+column+' stops opening',(t: import('node:test').TestContext)=>{
 const f=fixture(t);damage(f,(table==='asset_refs'?'DROP VIEW assets; ':'')+'ALTER TABLE '+table+' RENAME COLUMN '+column+' TO unexpected');refused(f,table+'.'+column);
});
test('a view cannot impersonate durable receipts',(t: import('node:test').TestContext)=>{const f=fixture(t);damage(f,'ALTER TABLE command_receipts RENAME TO saved_receipts; CREATE VIEW command_receipts AS SELECT * FROM saved_receipts');refused(f,'command_receipts');});
test('receipts lost after opening cannot execute an old command again',(t: import('node:test').TestContext)=>{
 const f=fixture(t),s=f.open(),command={id:'once',scope:s.editorScope(),type:'editorSave',operation:'add',args:['drivers',{name:'Once'}]};s.command(command);s.db.exec('PRAGMA foreign_keys=OFF; DROP TABLE command_receipts');
 const count=s.statement("SELECT count(*) n FROM records WHERE entity='drivers'").get().n;assert.throws(()=>s.command(command),/command_receipts/);assert.equal(s.statement("SELECT count(*) n FROM records WHERE entity='drivers'").get().n,count);
});
test('verified recovery copies and original format-one workspaces still open and upgrade',(t: import('node:test').TestContext)=>{
 const f=fixture(t),copy=new SqliteStore(path.join(f.dir,'copy','timing.sqlite'));assert.equal(Structure.check(copy.db),0);copy.close();
 const legacy=path.join(f.dir,'legacy');forkCopy(path.join(f.dir,'copy'),legacy);const s=new WorkingStore(legacy);try{assert.equal(Structure.check(s.db),6);assert.equal(s.get('drivers','d',true).value.name,'Driver');}finally{s.close();}
});
const canonical=(rows: HardRow[])=>rows.map(row=>JSON.stringify(row)).sort();
const dump=(s: HardStore)=>Object.fromEntries(s.statement("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>[name,canonical(s.statement('SELECT * FROM '+name).all())]));
// the catalogue index is the one table that is worked out from the others: a lost one is made again, a failed repair leaves nothing half done
test('a lost catalogue index is made again without touching the other tables, and later changes still reach it',(t: import('node:test').TestContext)=>{
 const f=fixture(t);let s=f.open();const before=dump(s);s.db.exec('DROP TABLE catalogue_index');s.close();s=f.open();assert.deepEqual(dump(s),before);
 s.command({id:'track-edit',type:'updateRecord',entity:'tracks',recordId:'t',expectedRevision:s.revision('tracks','t'),patch:{name:'Zebra'}});
 assert.ok(JSON.stringify(dump(s).catalogue_index).toLowerCase().includes('zebra'));
 assert.equal(s.statement('PRAGMA integrity_check').get().integrity_check,'ok');
});
