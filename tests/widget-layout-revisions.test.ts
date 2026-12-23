const test=require('node:test'),assert=require('node:assert/strict');
const Frame=global.Frame=require('../renderer/frame'),Settings=require('../renderer/widgetsettings'),W=require('../renderer/widgets');
test('6-unit manual typography survives control editing and JSON round trips; defaults stay readable',()=>{
 const w=W.newWidget('dret',0,0,0);
 for(const key of ['titleSize','valueSize','supportSize','labelSize','minSize']){Settings.change(w,'typography',key,6);assert.equal(Frame.typography(w)[key],6);}
 assert.deepEqual(Frame.typography(JSON.parse(JSON.stringify(w))),Frame.typography(w));
 assert.equal(Frame.typography({}).minSize,14);assert.equal(Frame.typography({}).titleSize,12);
 for(const key of ['titleSize','valueSize','supportSize','labelSize','minSize'])assert.equal(Frame.typography({typography:{[key]:-5}})[key],6);
});
