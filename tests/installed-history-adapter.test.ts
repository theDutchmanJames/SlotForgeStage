'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {isolateBootstrap,strictVerification,publishedScript}=require('../tools/qa/installed-history-adapter.cts');
test('packaged QA protections apply once to original and already-protected bootstrap',()=>{
 const old='app.disableHardwareAcceleration();\nmainWindow=win;win.setSize(1280,1000);';
 const fixed=isolateBootstrap(old);assert.equal(isolateBootstrap(fixed),fixed);
 assert(fixed.indexOf('app.setAsDefaultProtocolClient=()=>false;')<fixed.indexOf('app.disableHardwareAcceleration();'));
 assert.equal((fixed.match(/BrowserWindow.prototype.showInactive.call/g)||[]).length,1);
 assert.throws(()=>isolateBootstrap('unknown bootstrap'),/Unknown/);
});
test('package verification rejects candidate exceptions in both published formats',()=>{
 for(const prefix of ['', 'allowCandidate&&']){
  const code=`if(gates.includes(file))check();\n else if(${prefix}role==='timing'&&file==='sqlite-paddock.js')candidate();\n else throw Error('Unexpected change');`;
  const fixed=strictVerification(code);assert(!fixed.includes('candidate()'));assert(fixed.includes("else throw Error('Unexpected change')"));
 }
 // Paddock's .cts (2026-12): the same branch, formatted over several lines and closed by the else throw that follows
 const formatted=`    } else if (allowCandidate && role === 'timing' && file === 'sqlite-paddock.js')
      assert.equal(
        after.toString(),
        before.toString().replace('a', 'b')
      );
    else throw Error('Unexpected package source change ' + role + ' ' + file);`;
 const cut=strictVerification(formatted);
 assert(!cut.includes('sqlite-paddock') && !cut.includes('assert.equal'));
 assert.equal(cut,"    } else throw Error('Unexpected package source change ' + role + ' ' + file);");
 assert.throws(()=>strictVerification('different implementation'),/review/);
 assert.throws(()=>strictVerification(formatted+'\n'+formatted),/review/); // (two branches: not the published script)
});
test('a published script is read as .cjs, or as the .cts of the same name without its types',()=>{
 // (inside the project, where tools/ts-sources.cts says a missing x.cjs exists when x.cts does: the case publishedScript must see through)
 const tmp=path.join(__dirname,'../.tmp-test');fs.mkdirSync(tmp,{recursive:true});
 const dir=fs.mkdtempSync(path.join(tmp,'published-'));
 try{
  fs.writeFileSync(path.join(dir,'old.cjs'),'const a=1;');
  assert.equal(publishedScript(path.join(dir,'old.cjs')),'const a=1;');
  fs.writeFileSync(path.join(dir,'new.cts'),'const b: number = 2;');
  assert.equal(publishedScript(path.join(dir,'new.cjs')).replace(/ +/g,' '),'const b = 2;');
  assert.throws(()=>publishedScript(path.join(dir,'missing.cjs')),/ENOENT/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
const source=process.env.PADDOCK_SOURCE||process.env.SLOTFORGE_PADDOCK_SOURCE||([path.resolve(__dirname,'../../../SlotForge Slotcar Database'),path.resolve(__dirname,'../../Paddock')].find(p=>require('fs').existsSync(p))||path.resolve(__dirname,'../../../SlotForge Slotcar Database'));
test('current published Paddock harness remains compatible',{skip:!fs.existsSync(path.join(source,'tests/support/installed-history-bootstrap.cjs'))},()=>{
 const boot=isolateBootstrap(fs.readFileSync(path.join(source,'tests/support/installed-history-bootstrap.cjs'),'utf8'));
 assert.equal(isolateBootstrap(boot),boot);
 const verify=strictVerification(publishedScript(path.join(source,'scripts/verify-installed-history.cjs')));
 assert(!/file\s*===\s*'sqlite-paddock\.js'/.test(verify));
 new (require('node:vm').Script)(verify); // (what is left still parses: the copy the preparer writes runs)
});
