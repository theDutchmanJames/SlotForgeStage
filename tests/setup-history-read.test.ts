'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Database=require('../db'),Repository=require('../data-repository'),Client=require('../sqlite-client'),{migrateCopy}=require('../sqlite-migration'),{forkCopy,WorkingStore}=require('../sqlite-working'),UI=require('../renderer/editordata'),C=require('../renderer/championship'),P=require('../renderer/champpoints');
function fixture(t: import('node:test').TestContext){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf-setup-history-')),db=new Database(path.join(dir,'source.json')),seed=require('./fixtures/setup-history.cjs')(db);db.saveNow();const original=fs.readFileSync(db.file),copy=path.join(dir,'copy'),work=path.join(dir,'work');migrateCopy({source:db.file,destination:copy});forkCopy(copy,work);const store=new WorkingStore(work),repo=new Repository(db);t.after(async()=>{store.close();await db.writesIdle();assert.deepEqual(fs.readFileSync(db.file),original);fs.rmSync(dir,{recursive:true,force:true});});return {db,store,repo,work,...seed};}
/** A store the setup editor reads its history through (the JSON repository, the SQLite working store or the worker client): editorRead(kind, entity, options). */
interface SetupHistReadSource { editorRead(...args: unknown[]): unknown }
/** A read the stand-in championship screen is waiting for (pushed by the champData and champLists stand-ins in the vm). */
interface SetupHistPending { selection: { champId: string }; resolve(v: unknown): void }
/** A row of SQLite's EXPLAIN QUERY PLAN. */
interface SetupHistPlanRow { detail: string }
const read=(source: SetupHistReadSource,kind: unknown,opts?: unknown)=>UI.setupHistory({editorRead:(...args: unknown[])=>source.editorRead(...args)},kind,opts);

test('championship screens discard superseded selections and detached editor reads',async()=>{
 const vm=require('node:vm'),context=vm.createContext({}),pending: SetupHistPending[]=[];
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../renderer/championshipui.js'),'utf8'),context);
 context.pending=pending;context.box={innerHTML:'original',isConnected:true};
 vm.runInContext('champData=selection=>new Promise(resolve=>pending.push({selection,resolve}));champView.id="cup";',context);
 const first=vm.runInContext('renderChampStandings(box)',context);
 vm.runInContext('champView.id="other"',context);
 const second=vm.runInContext('renderChampStandings(box)',context);
 assert.equal(pending[0].selection.champId,'cup');assert.equal(pending[1].selection.champId,'other');
 pending[1].resolve({champs:[]});await second;context.box.innerHTML='latest selection';
 pending[0].resolve({champs:[{id:'cup'}]});await first;assert.equal(context.box.innerHTML,'latest selection');
 const detached=vm.runInContext('renderChampStandings(box)',context);context.box.isConnected=false;
 pending[2].resolve({champs:[]});await detached;assert.equal(context.box.innerHTML,'latest selection');
 context.api={list:async()=>[]};context.box.isConnected=true;
 vm.runInContext('champLists=()=>new Promise(resolve=>pending.push({resolve}));chEd={id:"cup"}',context);
 const editor=vm.runInContext('renderChampionships(box)',context);await new Promise(setImmediate);
 vm.runInContext('chEd={id:"other"}',context);pending[3].resolve({sessions:[]});await editor;
 assert.equal(context.box.innerHTML,'latest selection');assert.equal(vm.runInContext('chEd.lists',context),undefined);
});
test('championship progress, awards, reruns, team and class standings match full-history calculations',async (t: import('node:test').TestContext)=>{
 const {db,repo,store,cup}=fixture(t),ctx={drivers:db.data.drivers,teams:db.data.teams,setups:db.data.racesetups};
 for(const source of [repo,store]){
  const summaries=(await read(source,'champ-progress',{champIds:['cup']})).items,selected=(await read(source,'champ-sessions',{champIds:['cup']})).items;
  assert.equal(selected.length,5);assert(!summaries.some((s: SF.Session)=>'standings' in s));assert.deepEqual(C.progress(cup,summaries).rounds,C.progress(cup,db.data.sessions).rounds);assert.deepEqual(C.progress(cup,summaries).next,C.progress(cup,db.data.sessions).next);
  for(const overrides of [{},{drops:1},{teamRace:'split'},{teamRace:'team'}])for(const classId of ['', 'gt3'])assert.deepEqual(P.standings({...cup,...overrides},selected,{...ctx,classId}),P.standings({...cup,...overrides},db.data.sessions,{...ctx,classId}));
  for(const s of selected){assert.deepEqual(P.awardView(cup,s,selected,ctx),P.awardView(cup,s,db.data.sessions,ctx));for(const mode of ['award','undo','on','off'])assert.deepEqual(P.awardPatches(selected,s,mode,'now'),P.awardPatches(db.data.sessions,s,mode,'now'));}
  assert.deepEqual((await read(source,'champ-sessions',{sessionIds:['recording','deleted']})).items,selected);assert.deepEqual((await read(source,'champ-sessions',{champIds:[]})).items,[]);
 }
});
test('SQLite reads only selected session metadata and selected lap rows; lookup indexes remain in use',async (t: import('node:test').TestContext)=>{
 const {store}=fixture(t),statement=store.statement.bind(store),loaded: string[]=[];store.get=()=>{throw Error('Full record loaded');};store.asset=()=>{throw Error('Media loaded');};
 store.statement=(sql: string)=>{const stmt=statement(sql);return new Proxy(stmt,{get(target,key){const fn=target[key];if(typeof fn!=='function')return fn;return (...args: unknown[])=>{if(sql.startsWith('SELECT json FROM fields')&&args[0]==='sessions')loaded.push(args[1] as string);return fn.apply(target,args);};}});};
 await read(store,'champ-sessions',{champIds:['cup']});assert(loaded.length);assert(loaded.every(id=>!id.startsWith('other-')));
 assert(statement("EXPLAIN QUERY PLAN SELECT id FROM history_sessions WHERE json_extract(summary,'$.champ.id') IN (SELECT value FROM json_each(?)) AND ordinal>? ORDER BY ordinal LIMIT ?").all('["cup"]',-1,101).some((r: SetupHistPlanRow)=>r.detail.includes('history_championship')));
 assert(statement('EXPLAIN QUERY PLAN SELECT id FROM lap_index WHERE sessionId=?').all('recording').some((r: SetupHistPlanRow)=>r.detail.includes('lap_session')));
});
test('invalid, cross-selection and stale history cursors are refused',(t: import('node:test').TestContext)=>{
 const {repo,store}=fixture(t);for(const source of [repo,store]){
  const p=source.editorRead('champ-sessions','sessions',{champIds:['other']});assert(p.next);
  assert.throws(()=>source.editorRead('champ-sessions','sessions',{champIds:['cup'],cursor:p.next}),/cursor/);
  assert.throws(()=>source.editorRead('champ-sessions','sessions',{champIds:['other'],cursor:{...p.next,revision:'stale'}}),(e: NodeJS.ErrnoException)=>e.code==='CATALOGUE_CHANGED');
  for(const [kind,entity,o] of [['champ-sessions','laps',{champIds:['cup']}],['rival-laps','sessions',{id:'recording'}],['rival-sources','sessions',{}],['champ-sessions','sessions',{champIds:[{}]}],['champ-progress','sessions',{cursor:{ordinal:-1}}]])assert.throws(()=>source.editorRead(kind,entity,o));
 }
});
test('worker transport returns the same bounded projections as JSON',async (t: import('node:test').TestContext)=>{
 const {repo,work}=fixture(t),client=new Client();try{await client.openWorking(work);for(const [kind,o] of [['champ-progress',{champIds:['cup']}],['champ-sessions',{champIds:['other']}],['champ-sessions',{sessionIds:['recording']}]]){const a=await read(client,kind,o),b=await read(repo,kind,o);delete a.revision;delete b.revision;assert.deepEqual(a,b);}}finally{await client.close();}
});
test('a changed paged read restarts without mixing pages or partial scores',async()=>{
 let n=0;const api={editorRead:async()=>{n++;if(n===2)throw Object.assign(Error('changed'),{code:'CATALOGUE_CHANGED'});return n===1?{items:['old'],next:{}}:n===3?{items:['new'],next:{}}:{items:['last'],next:null};}};
 assert.deepEqual((await UI.setupHistory(api,'champ-sessions',{champIds:['cup']})).items,['new','last']);assert.equal(n,4);
});
