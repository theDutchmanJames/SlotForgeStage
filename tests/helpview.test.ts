const assert=require('node:assert/strict'),Help=require('../renderer/help'),V=require('../renderer/helpview');
const v=V.create({folders:Help.folders,WELCOME:Help.WELCOME}),topics=Help.folders(),ids=v.groups.flatMap((g: HelpGroup)=>g.ids);
/** a group of topics of the help view (helpview.js create: groups) */
interface HelpGroup { id: string; ids: string[] }
assert.equal(topics.length,90,'all current topics after retiring Phidget support and the retired SlotForge box (Arduino during a race), with Sector times and Timing Colours, with Database lists, Record Book, Timing Desk, Commentary Booth and Widget Workshop, Find and Racing Rules (2.4.0), without the Paddock and Circuit topics (SlotForge Stage), Swap Seats (2.5.0), Solo (2.5.2), Statistics (2.5.5), SlotForge Mega (2026-12); without the game systems, DS Electronics, the parallel port and Serial Port Sensors (SlotForge Stage)');assert(ids.includes('statistics'));assert(ids.includes('slotforgemega'));assert(ids.includes('swapseats'));assert(ids.includes('solo'));assert(!ids.includes('phidget'));assert(!ids.includes('paddock'));assert(!ids.includes('dscapture'));assert(!ids.includes('parallel'));assert(!ids.includes('serlines'));for(const id of ['fuel','fuelwidgets','bop','weather','wxwidgets','tyrewear','tyretemperature','customtyres','safetycar','pushsave','tokens','endurance','damage','carfailures','servicestop','resources','resourcerecovery','virtualrivals','rivalracing','strategywidgets','pitwidgets','tyrebarstyles'])assert(!ids.includes(id),id);assert(ids.includes('sqlitestorage'));assert.equal(new Set(ids).size,ids.length);assert.deepEqual([...ids].sort(),topics.map((t: { id: string })=>t.id).sort());
for(const t of topics){assert(v.search(t.title).some((x: { id: string })=>x.id===t.id),'search reaches '+t.id);assert(v.select(t.id));assert(v.html().includes(t.body),'full article is available: '+t.id);}
assert.equal(v.select('not-a-topic'),false);assert(v.select('start-guide'));assert(v.html().includes('Your first race'));
assert.equal(v.search('Lap Highlights')[0].id,'laphighlights');assert(v.search('flash').some((t: { id: string })=>t.id==='laphighlights'));
assert.deepEqual(v.search('pit stop').map((x: { id: string })=>x.id),v.search('pitstop').map((x: { id: string })=>x.id));assert(v.search('Drivethrough').some((x: { id: string })=>x.id==='setups'),'search includes body content');
assert.equal(v.search('no_such_topic_9273').length,0);assert.equal(v.search(' ').length,0);
v.state.query='<img src=x onerror=alert(1)>';assert(!v.html().includes('<img'));assert(v.html().includes('&lt;img'));assert(!v.html().includes('undefined'));
const sample=JSON.stringify(Help.SECTIONS);assert.equal(V.fuelExample,undefined,'no fuel example (SlotForge Stage)');v.html();assert.equal(JSON.stringify(Help.SECTIONS),sample);
v.select('penaltytiers');assert(v.state.opened.has('systems'));v.select('laphighlights');assert(v.state.opened.has('widgets'));v.state.articleOpened.add('laphighlights');assert(v.html().includes('data-help-more="laphighlights" open'));
assert.deepEqual(V.ROUTES.penaltytiers,{tab:'setup',setupSub:'penalties'});assert.equal(V.ROUTES.fuel,undefined);assert.equal(V.ROUTES.unknown,undefined);
// Event delegation must ignore unrelated and forged controls, and copy routes.
let dest: Record<string, string> | undefined;const box: SF.ScreenTestBox={innerHTML:'',querySelectorAll:()=>[]};v.render(box,{onNavigate:(d: Record<string, string>)=>{dest=d;}});box.onclick({target:{closest:()=>null}});box.onclick({target:{}});
box.onclick({target:{closest:()=>({dataset:{helpRoute:'unknown'}})}});assert.equal(dest,undefined);
box.onclick({target:{closest:()=>({dataset:{helpRoute:'penaltytiers'}})}});
Promise.resolve().then(()=>{assert.deepEqual(dest,V.ROUTES.penaltytiers);dest!.setupSub='wrong';assert.equal(V.ROUTES.penaltytiers.setupSub,'penalties');console.log('Help view: all 90 topics, grouping, full-content search, escaping, example validation, state and navigation passed.');});

for(const id of ['paddock','paddockcatalogue','paddockfiles','trackbuilder'])assert(!v.groups.some((g: HelpGroup)=>g.ids.includes(id)));


for(const id of ['paddockhistory','paddockhistorical','paddockhistoryuploads'])assert(!v.groups.some((g: HelpGroup)=>g.ids.includes(id)));
