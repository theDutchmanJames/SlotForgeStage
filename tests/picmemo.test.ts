// 1.60.2: the text of a picture is built once (renderer/picmemo.js), and the widgets that have a picture use it; a widget is compared part by part (renderer/canvas.js).
// The same picture with the same settings gives the very same text object again; another picture or another setting gives another text; small pictures are not remembered.
const path = require('path');
const R = path.join(__dirname, '..') + '/';
const PM = require(R + 'renderer/picmemo.js');
const makeSite = PM.site, sites: ReturnType<typeof makeSite>[] = [];
PM.site = () => { const s = makeSite(); sites.push(s); return s; }; // (the memories the widgets make: the round pictures first, then the other pictures)
const Wd = require(R + 'renderer/widgets.js');
PM.site = makeSite;
let fails = 0;
const say: (m: string, c: unknown, detail?: unknown) => void = (m, c) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const pic = (n: number, ch = 'A') => 'data:image/jpeg;base64,' + ch.repeat(n);

// ---- the helper ----
{ const s = PM.site(); let built = 0; const mk = () => { built++; return 'x'.repeat(10) + built; };
  const big = pic(5000), a = PM.once(s, [big, 1], mk), b = PM.once(s, [big, 1], mk);
  say('a big picture with the same settings: made once, the very same text comes back', built === 1 && a === b);
  const c = PM.once(s, [big, 2], mk);
  say('...another setting: made again', built === 2 && c !== a);
  const d = PM.once(s, [big, 1], mk);
  say('...and the first one is still remembered', built === 2 && d === a);
  const other = pic(5000, 'B'); PM.once(s, [other, 1], mk);
  say('another picture of the same size: made again (not mistaken for the first)', built === 3);
  const small = 'data:image/png;base64,AAAA'; let sb = 0; const s2 = PM.site(); PM.once(s2, [small], () => ++sb); PM.once(s2, [small], () => ++sb);
  say('a small picture is made again each time (cheap, and not kept)', sb === 2 && s2.list.length === 0);
  let nb = 0; PM.once(null, [big], () => ++nb); PM.once(null, [big], () => ++nb);
  say('without a place to remember in it simply builds', nb === 2);
  // limits: the number of pictures kept, and the amount of text
  const s3 = PM.site(); for (let i = 0; i < PM.MAX_ENTRIES + 5; i++) PM.once(s3, [pic(3000, String.fromCharCode(65 + (i % 26))) + i], () => 'y'.repeat(3000));
  say('only a number of pictures are kept, the newest', s3.list.length === PM.MAX_ENTRIES);
  const s4 = PM.site(); const hugeBuilder = () => 'z'.repeat(1e6); for (let i = 0; i < 20; i++) PM.once(s4, [pic(3000) + i], hugeBuilder);
  say('the text kept is counted: it stays within the limit (here 16 entries of one million characters)', s4.chars === s4.list.reduce((t: number, e: { size: number }) => t + e.size, 0) && s4.chars <= PM.MAX_CHARS);
  const s5 = PM.site(); const seventy = () => 'q'.repeat(70e6); PM.once(s5, [pic(3000) + 'a'], seventy); PM.once(s5, [pic(3000) + 'b'], seventy);
  say('when the text kept gets over the limit the oldest is let go, and the count is right after that', s5.list.length === 1 && s5.chars === 70e6 && s5.list[0].deps[0].endsWith('b'));
  { const s7 = PM.site(); let k7 = 0; const m7 = () => ++k7; const bg = pic(3000);
    PM.once(s7, [bg], m7); PM.once(s7, [bg, undefined], m7);
    say('settings that are not the same length are not the same settings', k7 === 2);
    PM.once(s7, [bg, 1], m7); PM.once(s7, [bg, '1'], m7); PM.once(s7, [bg, 0], m7); PM.once(s7, [bg, false], m7); PM.once(s7, [bg, null], m7); PM.once(s7, [bg, undefined], m7);
    say('...nor are 1 and "1", 0 and false, null and undefined (the settings are compared strictly)', k7 === 7);
    const s8 = PM.site(); const m8 = (i: string | number) => () => i; const bigs = Array.from({ length: PM.MAX_ENTRIES }, (_, i) => pic(3000, 'A') + i);
    bigs.forEach((b2, i) => PM.once(s8, [b2], m8(i)));
    let made = 0; PM.once(s8, [bigs[0]], () => { made++; return 'x'; }); // the oldest is asked for again: it is the one used last now
    PM.once(s8, [pic(3000, 'B')], m8('new'));
    PM.once(s8, [bigs[0]], () => { made++; return 'x'; });
    say('the picture that is used again is kept when a new one pushes the oldest out (the one used last comes first)', made === 0 && s8.list.length === PM.MAX_ENTRIES); }
  const s6 = PM.site(); let r6 = 0; const huge = () => { r6++; return 'h'.repeat(PM.MAX_CHARS + 1); };
  const h1 = PM.once(s6, [pic(3000)], huge), h2 = PM.once(s6, [pic(3000)], huge);
  say('one text bigger than the limit is still kept (the one just made is never let go)', s6.list.length === 1 && r6 === 1 && h1 === h2);
}

// ---- the widgets ----
const count = (k: 'av' | 'img') => sites[k === 'av' ? 0 : 1].list.length;
const big = pic(6000), frame = { zoom: 1.5 };
{ const a = Wd.avatarHtml(big, { frame }), b = Wd.avatarHtml(big, { frame });
  say('the avatar / car picture: the same picture gives the very same text', a === b && a.includes('class="avframe"') && a.includes(big));
  say('...with another frame it is another text', Wd.avatarHtml(big, { frame: { zoom: 2 } }) !== a);
  say('...mirrored it is another text, with the flip in it', Wd.avatarHtml(big, { frame, avatarMirror: true }).includes('scaleX(-1)') && !a.includes('scaleX(-1)'));
  { const before = count('av'); Wd.avatarHtml(big, { frame }); Wd.avatarHtml(big, { frame }); say('...it is made once and kept (one place in the memory, not two)', count('av') === before);
    const other = pic(6000, 'Q'); Wd.avatarHtml(other, { frame }); Wd.avatarHtml(other, { frame });
    say('...another picture is another place in the memory', count('av') === before + 1); }
  say('...and the text of a small picture is as it always was', Wd.avatarHtml('x.png', {}) === '<span class="avframe"><img class="avimg" src="x.png" alt="" style="transform:' + Wd.frameTransform(undefined) + '"></span>');
}
{ Wd.imageHtml(big, 'cover'); Wd.imageHtml(big, 'cover'); say('an image widget: made once and kept', count('img') === 1);
  const a = Wd.imageHtml(big, 'cover'), b = Wd.imageHtml(big, 'cover');
  say('an image widget (logo, image per lane or race): the same text again', a === b && a.includes('object-fit:cover') && Wd.imageHtml(big, 'contain') !== a && !Wd.imageHtml(big, 'contain').includes('object-fit') && Wd.imageHtml('', 'cover') === '');
}

// ---- 1.60.6: a big picture as a short link ----
const fs = require('fs');
const keepURL = { c: URL.createObjectURL, r: URL.revokeObjectURL }, made: Blob[] = [], gone: string[] = [];
URL.createObjectURL = b => { made.push(b); return 'blob:test/' + made.length; }; URL.revokeObjectURL = u => { gone.push(u); };
const b64 = (n: number, k = 7) => Buffer.from(Array.from({ length: n }, (_, i) => (i * k + 3) & 255)).toString('base64');
const big1 = 'data:image/png;base64,' + b64(3000), big2 = 'data:image/jpeg;base64,' + b64(3001, 11), big3 = 'data:image/png;base64,' + b64(3002, 13);
{ say('links are off until the app switches them on: a picture is given as it was', PM.link(big1) === big1 && made.length === 0 && PM.linkStats().on === false);
  PM.setLinks(true);
  const u1 = PM.link(big1), copy = Array.from(big1).join('');
  say('on: a big picture becomes a link (blob:...) and is made once', /^blob:/.test(u1) && made.length === 1 && PM.link(big1) === u1 && made.length === 1);
  say('...the same picture as another piece of text gives the same link (it is looked up by what it says)', PM.link(copy) === u1 && made.length === 1);
  say('...the file has the type of the picture and the size of the bytes in it', made[0].type === 'image/png' && made[0].size === 3000);
  const u2 = PM.link(big2);
  say('...another picture is another link, with its own type and size', u2 !== u1 && made.length === 2 && made[1].type === 'image/jpeg' && made[1].size === 3001);
  say('...and the count says what is kept', PM.linkStats().on === true && PM.linkStats().count === 2 && PM.linkStats().bytes === 6001);
  const small = 'data:image/png;base64,AAAA', far = 'file:///pictures/x.png' + 'a'.repeat(3000), svg = 'data:image/svg+xml,' + '%3Csvg%3E'.repeat(400), param = 'data:image/png;charset=x;base64,' + b64(3000), svgA = 'data:image/svg+xml,' + 'A'.repeat(3000);
  say('a small picture, an address, a picture that is not base64 and a header with more in it are given as they were', PM.link(small) === small && PM.link(far) === far && PM.link(svg) === svg && PM.link(svgA) === svgA && PM.link(param) === param && made.length === 2);
  say('...nothing (or something that is not text) stays nothing', PM.link(undefined) === undefined && PM.link('') === '' && PM.link(null) === null && PM.link(42) === 42);
  const bad = 'data:image/png;base64,' + '!!!'.repeat(1500);
  say('a picture that cannot be read is given as it was, without a link', PM.link(bad) === bad && made.length === 2);
  const keepC = URL.createObjectURL; let tries = 0; URL.createObjectURL = () => { tries++; throw new Error('no blobs here'); };
  const odd = 'data:image/png;base64,' + b64(3003, 17), o1 = PM.link(odd), o2 = PM.link(odd);
  URL.createObjectURL = keepC;
  say('when the window cannot make a link the picture is given as it was, and it is not tried again for every light', o1 === odd && o2 === odd && tries === 1);
  const stats = PM.linkStats(); PM.clearLinks();
  say('clearing lets every link go (the files are released, and only those: not the picture that could not be made into a link) and empties the count', gone.length === 2 && gone.includes(u1) && gone.includes(u2) && PM.linkStats().count === 0 && PM.linkStats().bytes === 0 && stats.count >= 3);
  say('...and the same picture is made again after that', PM.link(big1) !== undefined && /^blob:/.test(PM.link(big1)) && PM.link(big1) !== u1);
  PM.clearLinks();
  const nm = 'data:;base64,' + b64(3006, 43); PM.link(nm);
  say('a picture that says nothing about its type is given the type image/png', made[made.length - 1].type === 'image/png' && made[made.length - 1].size === 3006);
  PM.clearLinks();
  // limits: the number of pictures and the bytes they hold; the oldest is let go
  gone.length = 0; PM.MAX_LINKS = 3;
  const five = [1, 2, 3, 4, 5].map(i => 'data:image/png;base64,' + b64(3000 + i, 19 + i)), five1 = five.map(x => PM.link(x));
  say('only a number of pictures are kept as links: the newest', PM.linkStats().count === 3 && gone.length === 2 && gone[0] === five1[0] && gone[1] === five1[1]);
  const nBefore = made.length; const again = PM.link(five[0]);
  say('...a picture that was let go is made again when it is asked for', made.length === nBefore + 1 && again !== five1[0]);
  PM.MAX_LINKS = 256; PM.clearLinks(); gone.length = 0; PM.MAX_LINK_BYTES = 7000;
  const three = [1, 2, 3].map(i => 'data:image/png;base64,' + b64(3000, 30 + i)); three.forEach(x => PM.link(x));
  say('the bytes kept are counted too: over the limit the oldest are let go (here 2 of 3 pictures of 3000 bytes stay)', PM.linkStats().count === 2 && PM.linkStats().bytes === 6000 && gone.length === 1);
  PM.MAX_LINK_BYTES = 6000; PM.clearLinks(); gone.length = 0; three.slice(0, 2).forEach(x => PM.link(x));
  say('...exactly at the limit is still within it', PM.linkStats().count === 2 && PM.linkStats().bytes === 6000 && gone.length === 0);
  PM.MAX_LINK_BYTES = 10; PM.clearLinks(); const onlyOne = PM.link(big1);
  say('...but the picture that was just made is never the one let go', /^blob:/.test(onlyOne) && PM.linkStats().count === 1);
  PM.MAX_LINK_BYTES = 256e6; PM.clearLinks();
  // reading the bytes: the browser's own reader when it has one, else atob; both give the same bytes
  const keepFrom = Uint8Array.fromBase64; let fromCalls = 0;
  Uint8Array.fromBase64 = (s: string) => { fromCalls++; return new Uint8Array(Buffer.from(s, 'base64')); };
  const viaFrom = 'data:image/png;base64,' + b64(3004, 23); PM.link(viaFrom);
  say('the reader of the browser is used when it is there', fromCalls === 1 && made[made.length - 1].size === 3004);
  Uint8Array.fromBase64 = undefined; const viaAtob = 'data:image/png;base64,' + b64(3005, 29); PM.link(viaAtob);
  say('...and atob when it is not', fromCalls === 1 && made[made.length - 1].size === 3005);
  if (keepFrom) Uint8Array.fromBase64 = keepFrom; else delete Uint8Array.fromBase64;
  PM.clearLinks();
}
{ // switched off
  PM.setLinks(true); const lk = PM.link(big3), g0 = gone.length; PM.setLinks(false);
  say('switching the links off lets every link go and the pictures are given as they were again', gone.length === g0 + 1 && gone[gone.length - 1] === lk && PM.linkStats().count === 0 && PM.link(big3) === big3);
}
{ // the app turns it on, before it draws anything
  const app = fs.readFileSync(R + 'renderer/app.js', 'utf8'), wid = fs.readFileSync(R + 'renderer/widgets.js', 'utf8'), idx = fs.readFileSync(R + 'renderer/index.html', 'utf8');
  const on = app.indexOf('PicMemo.setLinks(true)'), live = app.indexOf("location.hash === '#live'"), render = on + app.slice(on).search(/  (?:await |const firstScreen = )?render\(\);\r?\n/);
  say('app.js switches the links on at the start, for the race window and for the second screen (before the #live branch and before anything is drawn)', on > 0 && live > on && render > live);
  say('a widget asks for the link of each picture', /const link = src => \(PM && typeof PM\.link === 'function' \? PM\.link\(src\) : src\)/.test(wid));
  say('picmemo.js is loaded before widgets.js', idx.indexOf('picmemo.js') > 0 && idx.indexOf('picmemo.js') < idx.indexOf('src="widgets.js"'));
}
// ---- 1.60.8: the other picture widgets use the links too ----
{ PM.setLinks(true); PM.clearLinks(); made.length = 0; gone.length = 0;
  const A = 'data:image/png;base64,' + b64(7000, 3), B = 'data:image/jpeg;base64,' + b64(7001, 5), C = 'data:image/png;base64,' + b64(7002, 7);
  sites.forEach(x => { x.list.length = 0; x.chars = 0; });
  const live = (h: string) => /src="blob:test\/\d+"/.test(h) && !h.includes('base64') && h.length < 1500;
  const av = Wd.avatarHtml(A, { frame: {} }), car = Wd.avatarHtml(B, { frame: { zoom: 1.5 }, avatarMirror: true }), logo = Wd.imageHtml(C, 'cover'), logo2 = Wd.imageHtml(C);
  say('a racer avatar, a slotcar picture and an image or logo are written with a short link, not with the picture', live(av) && live(car) && live(logo));
  say('...the rest of the text is as it was (the frame, the mirror, the fit)', av.startsWith('<span class="avframe"><img class="avimg" src="blob:') && car.includes('scaleX(-1)') && logo.includes('object-fit:cover') && logo2.includes('class="flagimg"') && !logo2.includes('object-fit'));
  say('...a picture is made into a file once, however many widgets show it (the cover and the plain image share one file)', made.length === 3 && (logo.match(/blob:test\/\d+/) || [])[0] === (logo2.match(/blob:test\/\d+/) || [])[0]);
  say('...the same call again gives the very same text and no new file', Wd.avatarHtml(A, { frame: {} }) === av && made.length === 3);
  const small = 'data:image/png;base64,AAAA';
  say('a small picture and a picture with an address stay as they were', Wd.avatarHtml(small, {}).includes('src="' + small + '"') && Wd.imageHtml('x.png').includes('src="x.png"'));
  // a link that is let go must not stay in a text that was made with it
  PM.clearLinks(); made.length = 0; gone.length = 0; PM.MAX_LINKS = 2;
  const urlOf = (h: string) => h.match(/blob:test\/\d+/)![0], alive = (h: string) => !gone.includes(urlOf(h));
  const t0 = Wd.avatarHtml(A, {}), url0 = urlOf(t0), tB0 = Wd.avatarHtml(B, {}); Wd.avatarHtml(C, {});
  say('only two links are kept here: the oldest (A) was let go, and its file released', gone.length === 1 && gone[0] === url0 && PM.linkStats().count === 2);
  const t0b = Wd.avatarHtml(A, {});
  say('a text that was made with a link that has been let go is made again (a picture asked for again must not get the old address)', t0b !== t0 && urlOf(t0b) !== url0 && alive(t0b));
  const tB1 = Wd.avatarHtml(B, {}), tC1 = Wd.avatarHtml(C, {});
  say('...also when it comes round again later (three pictures in two places): every text handed out has a link that is alive at that moment', alive(tB1) && alive(tC1) && tB1 !== tB0 && gone.length >= 3);
  const tC2 = Wd.avatarHtml(C, {}), tC3 = Wd.avatarHtml(C, {});
  say('...and a link that is kept gives the very same text again', tC2 === tC3 && alive(tC3));
  PM.MAX_LINKS = 256; PM.clearLinks(); made.length = 0; gone.length = 0;
  const n0 = Wd.avatarHtml(A, {}); PM.clearLinks(); const n1 = Wd.avatarHtml(A, {});
  say('clearing the links makes the texts again too (the old address is gone)', n1 !== n0 && n1.match(/blob:test\/\d+/)[0] !== n0.match(/blob:test\/\d+/)[0]);
  PM.setLinks(false); const off = Wd.avatarHtml(A, {}), on0 = off.includes(A);
  say('switched off, the same builders write the picture itself again', on0 && !off.includes('blob:'));
  PM.setLinks(true); const back = Wd.avatarHtml(A, {});
  say('...and switched on again, the text made while it was off is not kept: the link is written again', back.includes('blob:') && !back.includes(A));
  { // the memo of a site when the links change: the old text goes, its size goes with it, and a text that is still good is kept
    const gs = PM.site(), big = A + 'g', mkT = () => 'x'.repeat(500); let nb = 0; const bt = () => { nb++; return mkT(); };
    PM.clearLinks(); PM.once(gs, [big], bt); PM.once(gs, [big], bt);
    say('a text made after the links changed is kept as long as nothing changes again (made once, not every time)', nb === 1 && gs.list.length === 1 && gs.chars === 500, JSON.stringify([nb, gs.list.length, gs.chars]));
    PM.clearLinks(); PM.once(gs, [big], bt);
    say('...and when they change again it is made again, the old one is replaced (not kept next to it) and its size is taken off', nb === 2 && gs.list.length === 1 && gs.chars === 500, JSON.stringify([nb, gs.list.length, gs.chars]));
  }
  PM.setLinks(true); PM.clearLinks(); sites.forEach(x => { x.list.length = 0; x.chars = 0; });
}
{ // the widget code asks for the links where the picture goes into the text, and the second screen hands over the picture sets
  const { has } = require('./source.cjs');
  const wid = fs.readFileSync(R + 'renderer/widgets.js', 'utf8'), lv = fs.readFileSync(R + 'renderer/liveview.js', 'utf8');
  say('every picture of the widgets goes into the text as link(...): the avatar and slotcar picture, the image', ['avimg', 'flagimg'].every(c => new RegExp('<img class="' + c + '" src="\\$\\{esc\\(link\\(').test(wid)) && (wid.match(/src="\$\{esc\(link\(/g) || []).length === 2);
  say('the second screen hands over the picture sets', has(lv, '{ maxH: 0, imageSets: V.stat().imageSets }'));
}
PM.setLinks(false); URL.createObjectURL = keepURL.c; URL.revokeObjectURL = keepURL.r;

// the bytes in a file made for a picture are the bytes of the picture
(async () => {
  URL.createObjectURL = b => { made.push(b); return 'blob:test/' + made.length; };
  PM.setLinks(true); const keepFrom = Uint8Array.fromBase64;
  for (const reader of ['the reader of the browser', 'atob']) {
    Uint8Array.fromBase64 = reader === 'atob' ? undefined : (keepFrom || ((x: string) => new Uint8Array(Buffer.from(x, 'base64'))));
    const n0 = made.length, src = 'data:image/png;base64,' + b64(4000, reader === 'atob' ? 41 : 47); PM.link(src);
    const got = Buffer.from(await made[n0].arrayBuffer()), want = Buffer.from(src.split(',')[1], 'base64');
    say('the file made for a picture holds exactly the bytes of the picture (read with ' + reader + ')', got.length === 4000 && got.equals(want));
  }
  if (keepFrom) Uint8Array.fromBase64 = keepFrom; else delete Uint8Array.fromBase64;
  PM.setLinks(false); URL.createObjectURL = keepURL.c;
  console.log(fails ? `\n${fails} FAILED` : '\npicmemo PASSED');
  process.exit(fails ? 1 : 0);
})();
