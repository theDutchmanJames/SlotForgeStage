'use strict';
const assert=require('node:assert/strict');
function isolateBootstrap(code: string){
 const protocol='app.setAsDefaultProtocolClient=()=>false;app.removeAsDefaultProtocolClient=()=>false;';
 if(!code.includes(protocol)){
  assert(code.includes('app.disableHardwareAcceleration();'),'Unknown packaged bootstrap startup');
  code=code.replace('app.disableHardwareAcceleration();',protocol+'app.disableHardwareAcceleration();');
 }
 const window='mainWindow=win;win.setSize(1280,1000);',paint='win.setOpacity(0);BrowserWindow.prototype.showInactive.call(win);';
 assert(code.includes(window),'Unknown packaged bootstrap window');
 if(!code.includes(window+paint))code=code.replace(window,window+paint);
 return code;
}
function strictVerification(code: string){
 // Every published version is supported: the two compact .cjs ones and the formatted .cts (Paddock 2026-12, one statement over several
 // lines). Timing qualification never permits the exploratory candidate exception, even if --candidate was supplied: the branch is cut
 // from its `else if` up to the `else throw` that follows, which then takes its place.
 const candidate=/else if\s*\((?:allowCandidate\s*&&\s*)?role\s*===\s*'timing'\s*&&\s*file\s*===\s*'sqlite-paddock\.js'\)(?:(?!else\b)[\s\S])*?(?=else throw Error\()/g;
 assert((code.match(candidate)||[]).length===1,'Published package comparison changed; review it before running');
 code=code.replace(candidate,'');
 assert(!code.includes('sqlite-paddock.js'),'Candidate source exception remained');
 return code;
}
// A published Paddock script as the JavaScript it runs as: the .cjs, or (since Paddock's TypeScript conversion, 2026-12) the .cts of the
// same name with its types stripped.
function publishedScript(file: string){
 const fs=require('node:fs');
 // (statSync, not existsSync: under tools/ts-sources.cts a missing x.cjs "exists" when x.cts does)
 const there=(p: string)=>!!fs.statSync(p,{throwIfNoEntry:false}),cts=file.replace(/\.cjs$/,'.cts');
 if(there(file)||!there(cts))return fs.readFileSync(file,'utf8');
 return require('../quiet-strip.cts')(fs.readFileSync(cts,'utf8'),{mode:'strip'});
}
module.exports={isolateBootstrap,strictVerification,publishedScript};
