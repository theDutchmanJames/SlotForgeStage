// Renderer lifecycle and cache contracts; geometry is tested in real Electron.
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const Widgets=require('../renderer/widgets'),Timing=require('../renderer/timing');
const V=require('../renderer/widgetview');
(global as Record<string, unknown>).Widgets=Widgets;
for(const d of Widgets.REGISTRY)assert.equal(typeof V.adapters[V.kind(Widgets.newWidget(d.type,0,0,0))],'function',d.type);
assert.equal(V.kind({type:'textlane',opt:{composition:{}}}),'composition');
assert.equal(V.kind({type:'name'}),'text');
const stored={type:'name',lane:0,titleSpace:true,radius:14,opt:{columns:2},fonts:{value:'highvis'}};
const before=JSON.stringify(stored);V.kind(stored);V.attributes(stored);assert.equal(JSON.stringify(stored),before);
assert(!V.attributes({type:'avatar',opt:{picture:'data:image/png;base64,SECRET'}}).includes('SECRET'));

const S={carByLane:()=>({driverName:'James',carName:'Mosler'})};
assert.equal(Timing.contentKey({type:'name',lane:0},S),Timing.contentKey({type:'name',lane:0},S));
assert.notEqual(Timing.contentKey({type:'name',lane:0},S),Timing.contentKey({type:'name',lane:0},{carByLane:()=>({driverName:'Sam'})}));
assert.equal(Timing.contentKey({type:'name',opt:{text:'custom'}},S),null);
assert.equal(Timing.contentKey({type:'textlane',lane:0},S),null);

let now=0,fitError=false,formatError=false,colour='white',text='8.402',calls=0,created=0,disconnected=0,fits=0;
let nextRAF=0;const callbacks=new Map();
const el=()=>({style:{setProperty(){}},classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){},isConnected:true});
const ctx=vm.createContext({console:{error(){}},performance:{now:()=>now},
 requestAnimationFrame:(fn: () => void)=>{callbacks.set(++nextRAF,fn);return nextRAF;},cancelAnimationFrame:(id: number)=>callbacks.delete(id),
 ResizeObserver:class{ declare fn: unknown;constructor(fn: unknown){created++;this.fn=fn;}observe(){}disconnect(){disconnected++;}},
 Backdrop:{node:()=>null},Frame:{themeKey:()=>'',style:()=>({}),solidity:()=>1},Widgets:{def:()=>({})},
 Timing:{beginFrame:(s: unknown)=>s,content:(w: { id: number })=>{calls++;if(formatError&&w.id===1)throw Error('formatter');return {html:text,color:colour};}},
 WidgetView:{kind:()=> 'text',mount:(_: unknown,w: unknown,l: unknown)=>{let html='',writes=0;const val={style:{},get innerHTML(){return html;},set innerHTML(s){html=s;writes++;},get writes(){return writes;}};return {w,el:el(),val,layout:l,base:{},last:null};},fit:(n: { w: { id: number } })=>{fits++;if(fitError&&n.w.id===1)throw Error('fit');}}
});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../renderer/canvas.js'),'utf8'),ctx);const L=vm.runInContext('LiveCanvas',ctx);
const host={style:{},appendChild(){}},layout={ratioW:2,ratioH:1,widgets:[{id:1,type:'carname'},{id:2,type:'carname'}]};
let nodes=L.build(host,layout,2);fitError=true;L.paint(nodes,{});
assert.equal(nodes[0].last,null,'failed fit does not advance cache');assert.equal(nodes[1].last[0],text,'other widgets continue');assert(nodes[0].error);
const failedCalls=calls;L.paint(nodes,{});assert.equal(calls,failedCalls+1,'failed widget backs off, others continue');
fitError=false;now=1001;L.paint(nodes,{});assert.equal(nodes[0].error,null);assert.equal(nodes[0].last[0],text);
const writes=nodes.map((n: { val: { writes: number } })=>n.val.writes);colour='yellow';L.paint(nodes,{});assert.deepEqual(nodes.map((n: { val: { writes: number } })=>n.val.writes),writes,'colour-only does not rewrite content');
const previousFits=fits;L.paint(nodes,{});assert.equal(fits,previousFits,'unchanged content does not refit');
formatError=true;text='9.999';L.paint(nodes,{});assert.equal(nodes[0].last[0],'8.402');assert.equal(nodes[1].last[0],'9.999');
formatError=false;now=2002;L.paint(nodes,{});assert.equal(nodes[0].last[0],'9.999');
nodes.resize();assert.equal(callbacks.size,2);const oldNodes=nodes;
nodes=L.build(host,layout,2);assert.equal(disconnected,2);assert.equal(callbacks.size,0);assert(oldNodes.disposed);
const savedCalls=calls;oldNodes.update({});oldNodes.resize();assert.equal(calls,savedCalls);assert.equal(callbacks.size,0);
nodes.dispose();nodes.dispose();assert.equal(disconnected,created,'idempotent disposal releases every observer');
delete (global as Record<string, unknown>).Widgets;
console.log('Widget view registry, lifecycle, failure isolation, DOM retention and frame-cache regressions passed.');
