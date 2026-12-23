const H = require('../renderer/hardware.js');
/** a message of the Trackmate parser (hardware.ts trackmateParser): a tick, a lane, the call button or other */
interface HwEvent {
  type: string;
  ms?: number;
  lane?: number;
}
let fails = 0; const ok = (n: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fails++; };
ok('hex', H.hex([0, 15, 255]) === '00 0f ff');
ok('ascii shows dots for unprintable bytes', H.ascii([72, 105, 0, 10]) === 'Hi..');
ok('a log line has time, direction, size, hex and text', H.line(1234, '<-', [65, 66], 'report 1').includes('1.234  <-    2 B  41 42  report 1  |AB|'));
ok('parseHex: spaced, joined, 0x style', H.parseHex('01 0a FF').join() === '1,10,255' && H.parseHex('010aff').join() === '1,10,255' && H.parseHex('0x01, 0x0A').join() === '1,10');
ok('parseHex: rubbish is refused', H.parseHex('xyz') === null && H.parseHex('') === null && H.parseHex('abc') === null);
ok('describe a device', H.describe('serial', { usbVendorId: 0x0403, usbProductId: 0x6001 }) === 'COM port (USB 0403:6001)' && H.describe('hid', { vendorId: 1, productId: 2, productName: 'TM' }).includes('TM (0001:0002)'));
ok('setup commands for 2 lanes, normally closed, debounce 1: A2, C1, D1, I0, S, each ending in LF', H.trackmateInit({ lanes: 2, closed: true, debounce: 1 }).map((b: Uint8Array) => H.hex(b)).join('|') === '41 32 0a|43 31 0a|44 31 0a|49 30 0a|53 0a');
ok('setup values are limited (1-8 lanes, debounce 0-9, sensor type)', H.trackmateInit({ lanes: 20, closed: false, debounce: 99 }).map((b: Uint8Array) => String.fromCharCode(...b).trim()).join() === 'A8,C0,D9,I0,S');
ok('power commands: normally closed relay on = R, off = E; normally open is the other way round', H.hex(H.trackmatePower(true, true)) === '52 0a' && H.hex(H.trackmatePower(false, true)) === '45 0a' && H.hex(H.trackmatePower(true, false)) === '45 0a' && H.hex(H.trackmatePower(false, false)) === '52 0a');
{
  const P = H.trackmateParser(), ev: HwEvent[] = [], bytes = (s: string) => Array.from<string, number>(s, (c: string) => c.charCodeAt(0));
  [['2'], ['00\n\r'], ['200\n\r'], ['20'], ['0'], ['\n\r'], ['A'], ['W'], ['200\n\r'], ['187\n\r']].forEach(c => P.feed(bytes(c[0])).forEach((e: HwEvent) => ev.push(e)));
  ok('parser: ticks arrive in any pieces', ev.filter(e => e.type === 'tick').map(e => e.ms).join() === '200,200,200,200,187');
  ok('parser: lane A and the Trackcall button are separate events, not part of a tick', ev.some(e => e.type === 'lane' && e.lane === 1) && ev.some(e => e.type === 'call') && ev.length === 7);
  ok('parser: rubbish is reported as unknown', P.feed([0x7e]).map((e: HwEvent) => e.type).join() === 'other');
}
// ---- DS Electronics, the parallel port and serial-port sensors are not supported (SlotForge Stage) ----
ok('no DS capture tools are left', H.DS_TYPES === undefined && H.dsTypeName === undefined && H.dsCapture === undefined && H.serialConfig === undefined);
// ---- which timing hardware is in use (one at a time; with the drag sources on the page: drag-sources) ----
{ const c = H.timingChosen;
  ok('the choices without the drag sources are the Trackmate and a plugin, each with a name', H.TIMING.map((t: string[]) => t[0]).join() === 'trackmate,plugin' && H.TIMING.every((t: string[]) => typeof t[1] === 'string' && t[1]));
  ok('a choice that was made is the answer, whatever else is set up', c({ timingHw: 'trackmate' }) === 'trackmate' && c({ timingHw: 'plugin', tmDevice: { vid: 1 } }) === 'plugin');
  ok('hardware that is gone (the boards of lap racing too), and nothing chosen, never selects another interface', ['arduino', 'ds', 'parallel', 'serlines', 'mega', 'x', ''].every(v => c({ timingHw: v, tmDevice: { vid: 1 }, mgVirtual: true }) === 'none') && c({}) === 'none' && c(undefined) === 'none'); }
console.log(fails ? fails + ' FAILED' : 'hardware: all PASSED'); process.exit(fails ? 1 : 0);
