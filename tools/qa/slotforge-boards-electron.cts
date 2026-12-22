// (1.1.0) SlotForge Nano, Uno and Mega: the guide's boards on one page each, the virtual board, Start from the guide (the Uno's layouts A and B), the download
// named after the board, and the desk. Real app, isolated data, the virtual board only: never opens physical hardware.
const { app, dialog } = require('electron'), fs = require('fs'), path = require('path'), assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../../../outputs/slotforge-boards'), data = path.resolve(__dirname, '../../.tmp-test/slotforge-boards-' + process.pid);
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(data, { recursive: true }); app.setPath('appData', data); app.disableHardwareAcceleration();
process.env.LOCALAPPDATA = path.join(data, 'local');
dialog.showMessageBox = async () => ({ response: 0 }); dialog.showErrorBox = (t: string, m: string) => { console.error(t, m); };
let done = false; const wait = (ms: number) => new Promise(r => setTimeout(r, ms)); const timer = setTimeout(() => app.exit(2), 120000);
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.hide();
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return; done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => { for (let i = 0; i < 3; i++) { win.webContents.invalidate(); await wait(120); } fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
    const page = async (sub: string) => { await run(`state.hwSub='${sub}';renderHardwareArea(document.querySelector('#settingsbox'));`); await wait(300); };
    try {
      await wait(500); win.setMinimumSize(0, 0); win.setContentSize(1400, 1600);
      await run(`window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));window.confirm=()=>true;
        window.qaDownloads=[];URL.createObjectURL=()=>'blob:qa';HTMLAnchorElement.prototype.click=function(){qaDownloads.push(this.download);};
        state.tab='settings';state.settingsSub='hardware';await render();`);
      // the desk lists the three boards, and no longer the old sketch
      await page('overview');
      assert(await run(`const t=document.querySelector('#settingsbox').textContent;return t.includes('SlotForge Nano')&&t.includes('SlotForge Uno')&&t.includes('SlotForge Mega')&&!document.querySelector('[data-hd-card="arduino"]');`), 'the desk lists SlotForge Nano, Uno and Mega');
      // SlotForge Uno: its page, its board, the virtual Uno
      await page('uno');
      assert(await run(`return document.querySelector('.mg-conn b').textContent==='SlotForge Uno'&&document.querySelectorAll('#mg-board [data-mg-pin]').length===20&&document.querySelector('#mg-board').getAttribute('aria-label')==="The Arduino Uno's pins";`), 'the Uno page draws an Uno');
      assert.equal(await run(`return document.querySelectorAll('#mg-lanes option').length;`), 8, 'up to 8 lanes on an Uno');
      await run(`const v=document.querySelector('#mg-virtual');v.checked=true;v.dispatchEvent(new Event('change',{bubbles:true}));await v.onchange({target:v});`); await wait(2500);
      assert(await run(`return SlotMega.link.connected&&SlotMega.link.version&&SlotMega.link.version.board==='uno'&&state.settings.mgBoard==='uno'&&Hardware.timingChosen(state.settings)==='mega';`), 'the virtual Uno connects and says it is an Uno');
      // layout A: everything on two lanes; sectors with the start light bridge do not fit
      await run(`state.settings=await api.setSettings({mgLanes:2,mgParts:{sectors:true,laneCalls:true,central:true,yellow:true,startLight:true,flags:true}});await (async()=>{})();`); await page('uno');
      assert(await run(`return document.querySelector('#mg-apply').disabled&&document.querySelector('.mg-warn').textContent.includes('share pins');`), 'sectors and the start light bridge cannot both fit an Uno');
      await run(`state.settings=await api.setSettings({mgParts:{sectors:false,laneCalls:true,central:true,yellow:true,startLight:true,flags:true}});`); await page('uno');
      assert(await run(`return document.querySelector('.mg-name').textContent.includes('layout A, step 8');`), 'layout A, step 8 is named');
      await run(`document.querySelector('#mg-apply').click();`); await wait(800);
      assert(await run(`return mg.draft.A4.role==='power'&&mg.draft.A5.role==='full'&&mg.draft.D10.role==='red'&&mg.draft.D12.role==='flagyellow'&&mg.draft.A2.role==='lanecall';`), 'layout A fills the guide\'s pins');
      await run(`document.querySelector('#mg-save').click();`); await wait(1200);
      assert(await run(`return SlotMega.link.layout.A0&&SlotMega.link.layout.A0.role==='finish'&&SlotMega.link.layout.A4.role==='power';`), 'the layout is saved on the (virtual) Uno and read back');
      await shot('uno-layout-a');
      // layout B: eight lanes; no lane calls, sectors or start light
      await run(`state.settings=await api.setSettings({mgLanes:8,mgParts:{sectors:false,laneCalls:false,central:true,yellow:true,startLight:false,flags:true}});`); await page('uno');
      assert(await run(`return document.querySelector('[data-mg-part="laneCalls"]').disabled&&document.querySelector('[data-mg-part="startLight"]').disabled&&document.querySelector('.mg-name').textContent.includes('layout B, flag lights');`), 'layout B: the parts an Uno has no pins for are off');
      await run(`document.querySelector('#mg-apply').click();`); await wait(800);
      assert(await run(`return mg.draft.D9.role==='finish'&&mg.draft.D9.arg===8&&mg.draft.D6.role==='power'&&mg.draft.D7.role==='full';`), 'layout B fills the guide\'s pins');
      await shot('uno-layout-b');
      await run(`document.querySelector('#mg-download').click();`);
      // SlotForge Nano: its page and board, its download
      await page('nano');
      assert(await run(`return document.querySelector('.mg-conn b').textContent==='SlotForge Nano'&&document.querySelectorAll('#mg-board [data-mg-pin]').length===20&&document.querySelector('#mg-board').textContent.includes('A7');`), 'the Nano page draws a Nano (A6/A7 greyed)');
      await run(`document.querySelector('#mg-download').click();`);
      await shot('nano-page');
      // SlotForge Mega: still the Mega's board
      await page('mega');
      assert(await run(`return document.querySelector('.mg-conn b').textContent==='SlotForge Mega'&&document.querySelectorAll('#mg-board [data-mg-pin]').length===70&&document.querySelectorAll('#mg-lanes option').length===16;`), 'the Mega page draws a Mega');
      await run(`document.querySelector('#mg-download').click();`);
      const v = await run('return SlotMega.VERSION');
      assert.deepEqual(await run('return qaDownloads'), [`SlotForgeUno-${v}.zip`, `SlotForgeNano-${v}.zip`, `SlotForgeMega-${v}.zip`], 'the sketch is named after each board');
      // the desk: the Uno counts the laps
      await page('overview');
      assert(await run(`return document.querySelector('.hd-hero h1').textContent==='SlotForge Uno';`), 'the desk says SlotForge Uno counts the laps');
      await shot('desk');
      assert.deepEqual(await run('return qaErrors'), []);
      fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ passed: true, version: v }, null, 2));
      console.log('SLOTFORGE BOARDS ELECTRON PASS'); clearTimeout(timer); app.quit();
    } catch (e: unknown) { console.error(e); fs.writeFileSync(path.join(out, 'failure.txt'), String((e as Error).stack || e)); app.exit(1); }
  });
});
require('../../main');
