// Isolated real-app UI checks. DS uses an in-memory serial stream; the SlotForge Nano and Uno pages are drawn at every width and theme (1.1.0).
const {app}=require('electron'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const out=path.resolve(__dirname,'../../../outputs/interface-pages'),data=path.resolve(__dirname,'../../.tmp-test/interface-pages-'+process.pid);fs.mkdirSync(out,{recursive:true});fs.mkdirSync(data,{recursive:true});app.setPath('appData',data);app.disableHardwareAcceleration();
let done=false;const wait=(ms: number)=>new Promise(r=>setTimeout(r,ms));const timer=setTimeout(()=>app.exit(1),90000);
app.on('browser-window-created',(_: Electron.Event,win: Electron.BrowserWindow)=>{win.hide();win.webContents.on('did-finish-load',async()=>{if(done||!win.webContents.getURL().endsWith('index.html'))return;done=true;const run=(code: string)=>win.webContents.executeJavaScript('(async()=>{'+code+'})()');
try{
 await wait(400);win.setMinimumSize(0,0);win.setContentSize(1540,1100);win.showInactive();
 await run(`window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));state.tab='settings';state.settingsSub='hardware';state.hwSub='ds';await render();`); // (1.1.0: the old SlotForge Nano / Uno page is retired; the guide boards' pages are drawn below)
 // Capture all page/theme/width combinations; only the pins table may scroll internally.
 for(const page of ['ds','nano','uno'])for(const [width,theme]of [[1540,'dark'],[1000,'ocean'],[600,'light'],[420,'dark']] as [number,string][]){
  win.setContentSize(width,1100);await run(`document.documentElement.dataset.theme='${theme}';state.hwSub='${page}';renderHardwareArea(document.querySelector('#settingsbox'));document.querySelectorAll('[data-interface-section]').forEach(s=>s.open=s.dataset.interfaceSection==='connection');scrollTo(0,0);`);await wait(100);
  assert(await run(`return document.documentElement.scrollWidth<=innerWidth+2;`),'page overflow '+page+'/'+width);
  assert(await run(`return [...document.querySelectorAll('.interface-setup [id]')].every((n,i,a)=>a.findIndex(x=>x.id===n.id)===i);`),'duplicate IDs');
  fs.writeFileSync(path.join(out,page+'-'+width+'-'+theme+'.png'),(await win.webContents.capturePage()).toPNG());
  if(width===420&&page==='ds'){await run(`document.querySelectorAll('[data-interface-section]').forEach(s=>s.open=true);`);await wait(60);assert(await run(`return document.documentElement.scrollWidth<=innerWidth+2;`),'open folders overflow '+page);await run(`document.querySelector('[data-interface-go="serial"]').click();`);await wait(60);fs.writeFileSync(path.join(out,page+'-420-expanded.png'),(await win.webContents.capturePage()).toPNG());}

 }
 await run(`state.hwSub='ds';renderHardwareArea(document.querySelector('#settingsbox'));window.dsWritten=0;dsc.dev={open:async c=>{window.dsOpened=c;},close:async()=>{},setSignals:async s=>{window.dsSignals=s;},getSignals:async()=>({clearToSend:true}),readable:new ReadableStream({start(c){window.dsController=c;}}),writable:new WritableStream({write(){dsWritten++;}})};dsc.info={usbVendorId:0x403,usbProductId:0x6001};state.settings=await api.setSettings({dsType:'ds300'});renderDsSettings(document.querySelector('#hwbox'));document.querySelector('#ds-baud').value='19200';document.querySelector('#ds-baud').onchange({target:document.querySelector('#ds-baud')});await document.querySelector('#ds-conn').onclick();`);await wait(100);
 assert(await run(`return dsc.open&&document.querySelector('#ds-baud').disabled&&dsOpened.baudRate===19200&&document.querySelector('.tm-headerstate').textContent.includes('Connected for timing')&&[...document.querySelectorAll('[name="dstype"]')].every(e=>e.disabled);`),'DS connection status and immutable model');
 await run(`document.querySelector('[data-interface-go="monitor"]').click();dsController.enqueue(new Uint8Array([76,49,32,55,46,51,53,13,10]));document.querySelector('#ds-note').value='Lane 1 passed the sensor';document.querySelector('#ds-addnote').click();`);await wait(100);
 assert(await run(`return dsc.bytes===9&&document.querySelector('#ds-log').textContent.includes('Lane 1 passed the sensor')&&dsWritten===0;`),'DS capture data/notes without writes');
 win.setContentSize(1540,1100);await run(`document.documentElement.dataset.theme='dark';document.querySelector('[data-interface-go="monitor"]').click();`);await wait(80);fs.writeFileSync(path.join(out,'ds-capture.png'),(await win.webContents.capturePage()).toPNG());
 await run(`await document.querySelector('#ds-conn').onclick();`);assert(await run(`return !dsc.open&&!document.querySelector('#ds-baud').disabled;`));
 await run(`document.querySelector('[data-interface-go="serial"]').click();document.querySelector('#ds-preset').click();`);
 assert.equal(await run(`return dsc.cfg.baud;`),56000,'DS-300 reference speed');
 assert(await run(`return !!document.querySelector('[name="dstype"][value="ds0045"]')&&[...document.querySelector('#ds-baud').options].some(o=>o.value==='56000');`),'DS-0045 and 56000 available');
 await run(`document.querySelector('[data-interface-go="check"]').click();const file=new File([Hardware.dsCapture({type:'ds300'},[Hardware.line(0,'<-',[0,13,10,255])])],'synthetic-capture.txt',{type:'text/plain'});await document.querySelector('#ds-check').onchange({target:{files:[file]}});`);
 assert(await run(`return document.querySelector('#ds-check-result').textContent.includes('4 byte(s)')&&dsWritten===0;`),'offline capture check does not write to a port');
 fs.writeFileSync(path.join(out,'ds-offline-check.png'),(await win.webContents.capturePage()).toPNG());
 // File reads can complete out of order; the selected file must own the result.
 await run(`window.oldCheck=document.querySelector('#ds-check').onchange({target:{files:[{size:100,text:()=>new Promise(r=>window.finishOldCheck=r)}]}});const file=new File([Hardware.dsCapture({},[Hardware.line(0,'<-',[78,79,84,69])])],'note-payload.txt');await document.querySelector('#ds-check').onchange({target:{files:[file]}});finishOldCheck(Hardware.dsCapture({},[Hardware.line(0,'<-',[1])]));await oldCheck;`);
 assert(await run(`return document.querySelector('#ds-check-result').textContent.includes('4 byte(s)');`),'latest selected capture wins; NOTE payload is counted');
 // A delayed picker must not let Connect open the previous port.
 await run(`window.serialDescriptor=Object.getOwnPropertyDescriptor(navigator,'serial');window.pickCalls=0;Object.defineProperty(navigator,'serial',{configurable:true,value:{requestPort:()=>{pickCalls++;return new Promise(r=>window.finishPick=r);}}});window.pendingPick=document.querySelector('#ds-find').onclick();`);
 assert(await run(`return document.querySelector('#ds-find').disabled&&document.querySelector('#ds-conn').disabled&&[...document.querySelectorAll('[name="dstype"]')].every(e=>e.disabled)&&!(await dscOpen());`),'pending picker locks connection and model');
 await run(`finishPick(dsc.dev);await pendingPick;if(serialDescriptor)Object.defineProperty(navigator,'serial',serialDescriptor);else delete navigator.serial;`);
 assert.equal(await run(`return pickCalls;`),1);
 // Actual failed-close UI and its recovery action.
 await run(`window.closeAttempts=0;dsc.dev={open:async()=>{},setSignals:async()=>{},getSignals:async()=>({}),readable:null,close:async()=>{if(++closeAttempts===1)throw Error('QA close busy');}};await dscOpen();await dsc.loop;`);
 assert(await run(`return document.querySelector('#ds-conn').textContent==='Retry disconnect'&&document.querySelector('#ds-find').disabled&&document.querySelector('#ds-baud').disabled&&document.querySelector('#ds-msg').textContent.includes('QA close busy');`),'failed close preserves port ownership and visible recovery');
 await run(`document.querySelector('[data-interface-go="connection"]').click();`);await wait(60);fs.writeFileSync(path.join(out,'ds-close-retry.png'),(await win.webContents.capturePage()).toPNG());
 await run(`await document.querySelector('#ds-conn').onclick();`);
 assert(await run(`return closeAttempts===2&&!dsc.needsClose&&document.querySelector('#ds-conn').textContent==='Connect'&&!document.querySelector('#ds-find').disabled;`),'retry disconnect closes once and restores controls');
 await run(`dsc.dev.open=async()=>{throw Error('QA port busy');};await document.querySelector('#ds-conn').onclick();`);
 assert(await run(`return document.querySelector('#ds-msg').textContent.includes('QA port busy')&&!document.querySelector('#ds-conn').disabled;`),'connection error survives redraw');
 // (1.1.0) the virtual Trackmate (trackmatesim.ts, it was the retired box's simulator): it connects and its imaginary cars cross the sensors
 await run(`await tmClose().catch(()=>{});window.qaTmHits=0;Trackmate.link.on(e=>{if(e&&e.type==='hit')qaTmHits++;});await tmUseVirtual();`);
 for(let i=0;i<40&&!(await run('return qaTmHits>0'));i++)await wait(250);
 assert(await run(`return Trackmate.link.connected&&qaTmHits>0;`),'the virtual Trackmate connects and counts crossings');
 await run(`await tmClose();`);
 assert.deepEqual(await run('return qaErrors'),[]);
 fs.writeFileSync(path.join(out,'electron-results.json'),JSON.stringify({passed:true,checks:['virtual Trackmate connection and crossings','SlotForge Nano and Uno pages at every width','section navigation and redraw persistence','DS serial configuration and immutable connected model','56000 baud reference setting and DS-0045 selection','offline binary capture validation without port writes','latest capture file wins and NOTE payload counts','pending port picker locks connection and model','failed-close ownership and retry recovery','connection error persistence','DS receive stream and notes without protocol writes','disconnect controls','no overflow at 1540/1000/600/420 across themes','no duplicate IDs','no runtime errors']},null,2));console.log('INTERFACE PAGES ELECTRON PASS');clearTimeout(timer);app.quit();
}catch(e){console.error(e);console.error(await run('return qaErrors'));fs.writeFileSync(path.join(out,'failure.png'),(await win.webContents.capturePage()).toPNG());app.exit(1);}
});});require('../../main');
