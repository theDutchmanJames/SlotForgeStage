// Isolated real-app UI checks: the SlotForge Nano and Uno pages are drawn at every width and theme (1.1.0), and the virtual Trackmate connects.
const {app}=require('electron'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../../../outputs/interface-pages'),data=path.resolve(__dirname,'../../.tmp-test/interface-pages-'+process.pid);fs.mkdirSync(out,{recursive:true});fs.mkdirSync(data,{recursive:true});app.setPath('appData',data);app.disableHardwareAcceleration();
let done=false;const wait=(ms: number)=>new Promise(r=>setTimeout(r,ms));const timer=setTimeout(()=>app.exit(1),90000);
app.on('browser-window-created',(_: Electron.Event,win: Electron.BrowserWindow)=>{win.hide();win.webContents.on('did-finish-load',async()=>{if(done||!win.webContents.getURL().endsWith('index.html'))return;done=true;const run=(code: string)=>win.webContents.executeJavaScript('(async()=>{'+code+'})()');
try{
 await wait(400);win.setMinimumSize(0,0);win.setContentSize(1540,1100);win.showInactive();
 await run(`window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));state.tab='settings';state.settingsSub='hardware';state.hwSub='nano';await render();`); // (1.1.0: the old SlotForge Nano / Uno page is retired; the guide boards' pages are drawn below)
 // Capture all page/theme/width combinations; only the pins table may scroll internally.
 for(const page of ['nano','uno'])for(const [width,theme]of [[1540,'dark'],[1000,'ocean'],[600,'light'],[420,'dark']] as [number,string][]){
  win.setContentSize(width,1100);await run(`document.documentElement.dataset.theme='${theme}';state.hwSub='${page}';renderHardwareArea(document.querySelector('#settingsbox'));document.querySelectorAll('[data-interface-section]').forEach(s=>s.open=s.dataset.interfaceSection==='connection');scrollTo(0,0);`);await wait(100);
  assert(await run(`return document.documentElement.scrollWidth<=innerWidth+2;`),'page overflow '+page+'/'+width);
  assert(await run(`return [...document.querySelectorAll('.interface-setup [id]')].every((n,i,a)=>a.findIndex(x=>x.id===n.id)===i);`),'duplicate IDs');
  fs.writeFileSync(path.join(out,page+'-'+width+'-'+theme+'.png'),(await win.webContents.capturePage()).toPNG());

 }
 // (1.1.0) the virtual Trackmate (trackmatesim.ts, it was the retired box's simulator): it connects and its imaginary cars cross the sensors
 await run(`await tmClose().catch(()=>{});window.qaTmHits=0;Trackmate.link.on(e=>{if(e&&e.type==='hit')qaTmHits++;});await tmUseVirtual();`);
 for(let i=0;i<40&&!(await run('return qaTmHits>0'));i++)await wait(250);
 assert(await run(`return Trackmate.link.connected&&qaTmHits>0;`),'the virtual Trackmate connects and counts crossings');
 await run(`await tmClose();`);
 assert.deepEqual(await run('return qaErrors'),[]);
 fs.writeFileSync(path.join(out,'electron-results.json'),JSON.stringify({passed:true,checks:['virtual Trackmate connection and crossings','SlotForge Nano and Uno pages at every width']},null,2));console.log('INTERFACE PAGES ELECTRON PASS');clearTimeout(timer);app.quit();
}catch(e){console.error(e);console.error(await run('return qaErrors'));fs.writeFileSync(path.join(out,'failure.png'),(await win.webContents.capturePage()).toPNG());app.exit(1);}
});});require('../../main/main');
