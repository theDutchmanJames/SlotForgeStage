'use strict';
/** A database's data as empty() makes it: every table of schema.js, empty, and the extra fields of each kind; the tests fill in rows. */
interface StorageReviewData {
  customFields: Record<string, SF.DbCustomField[]>;
  [table: string]: any; // any: a table named by schema.js (dynamic key), whose rows the tests fill in and read deep (widgets' options, compositions)
}
// Storage review repairs: layout team links and 'none' sentinels, shared-library
// field/name matching, backup identities,
// the old-name migration of race-resume.json and generic session removal.
const tidy = require('./tidy.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Transfer=require('../main/transfer'),Packs=require('../main/contentpacks');
const Backup=require('../main/backup'),Database=require('../main/db'),Repository=require('../main/data-repository'),schema=require('../main/schema');
const empty=()=>{const d: StorageReviewData={customFields:{}};for(const k of Object.keys(schema)){d[k]=[];d.customFields[k]=[];}return d;};

test('a top-level layout widget fixed to a team exports and remaps that team',()=>{
 const src=empty();src.teams.push({id:'T1',name:'Red'});
 src.layouts.push({id:'L1',name:'X',widgets:[{type:'teamname',opt:{team:'T1'}},{type:'composed',opt:{composition:{root:{kind:'component',component:'teamname',options:{team:'T1'}}}}}]});
 const bundle=Transfer.collect(src,{layouts:['L1']});assert.deepEqual(bundle.items.teams.map((t: SF.Team)=>t.id),['T1']);
 assert.deepEqual(Transfer.dependencies(src,{layouts:['L1']}).teams,[{id:'T1',required:false}]);
 const d=empty();Transfer.apply({data:d,saveNow(){}},bundle);const id=d.teams[0].id;
 assert.equal(d.layouts[0].widgets[0].opt.team,id);assert.equal(d.layouts[0].widgets[1].opt.composition.root.options.team,id);
 // Without the team the link is cleared, never left pointing at another database's team.
 const alone=Transfer.collect(src,{layouts:['L1']},false),d2=empty();Transfer.apply({data:d2,saveNow(){}},alone);assert.equal(d2.layouts[0].widgets[0].opt.team,'');
});

test('content packs refuse a personal team link on a top-level widget, as in a composition',()=>{
 const pack=(team: unknown)=>({format:Packs.FORMAT,apiVersion:Packs.API,manifest:{id:'club.review',name:'R',version:'1.0.0',author:'A',license:'CC0',minAppVersion:'1.0.0'},items:{layouts:[{id:'L1',name:'X',widgets:[team]}]}});
 assert.throws(()=>Packs.validate(pack({type:'teamname',opt:{team:'T1'}})),/Missing dependency: teams/);
 assert.throws(()=>Packs.validate(pack({type:'composed',opt:{composition:{root:{kind:'component',component:'teamname',options:{team:'T1'}}}}})),/Missing dependency: teams/);
 assert.doesNotThrow(()=>Packs.validate(pack({type:'teamname',opt:{}})));
});

test("'none' image sets and row designs survive an import",()=>{
 const d=empty(),bundle={format:Transfer.FORMAT,fileVersion:1,items:{layouts:[{id:'L1',name:'X',widgets:[{type:'avatar',opt:{imageSet:'none'}},{type:'leaderboard',opt:{design:'none'}}]}]}};
 Transfer.apply({data:d,saveNow(){}},bundle);assert.equal(d.layouts[0].widgets[0].opt.imageSet,'none');assert.equal(d.layouts[0].widgets[1].opt.design,'none');
});


test('backups without identities or with duplicate identities are refused',()=>{
 assert.match(Backup.check(Backup.make({drivers:[{name:'A'}]})).error,/without an identity/);
 assert.match(Backup.check(Backup.make({drivers:[{id:'a'},{id:'a'}]})).error,/same identity/);
 assert.equal(Backup.check(Backup.make({drivers:[{id:'a'},{id:'b'}]})).ok,true);
});

test("generic remove('sessions') on JSON takes the laps and car counters along",async (t: import('node:test').TestContext)=>{
 const dir=tidy(fs.mkdtempSync(path.join(os.tmpdir(),'sf-review-'))),db=new Database(path.join(dir,'database.json'));t.after(async()=>{await db.writesIdle();fs.rmSync(dir,{recursive:true,force:true});});
 db.data.slotcars=[{id:'c',model:'Car',lapsDriven:2,lapsSinceService:2}];db.data.sessions=[{id:'s',date:'2026-01-01',standings:[{carId:'c'}]}];
 db.data.laps=[{id:'l1',sessionId:'s',carId:'c',time:1},{id:'l2',sessionId:'s',carId:'c',time:1}];db.saveNow();
 await new Repository(db).remove('sessions','s');
 assert.equal(db.data.sessions.length,0);assert.equal(db.data.laps.length,0);assert.equal(db.data.slotcars[0].lapsDriven,0);
});
