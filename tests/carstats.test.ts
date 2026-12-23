// 1.30.0: the statistics of a slotcar (carstats.js): the service interval, the laps since the last service, which laps count for it and the words.
const C = require('../renderer/carstats.js');
let fails = 0;
/** a car on the Service Due card (carstats.js dueList) */
interface CarDueRow {
  carId: string;
  name: string;
  since: number;
  over: number;
}
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

// ---- Laps Driven and Laps Since Last Interval
ok('Laps Driven is the whole number the database keeps (nothing, text, a negative number or a fraction is tidied)', C.lapsDriven({ lapsDriven: 12 }) === 12 && C.lapsDriven({}) === 0 && C.lapsDriven(null) === 0 && C.lapsDriven({ lapsDriven: 'x' }) === 0 && C.lapsDriven({ lapsDriven: -4 }) === 0 && C.lapsDriven({ lapsDriven: 7.9 }) === 7);
ok('Laps Since Last Interval is what the database keeps', C.sinceOf({ lapsDriven: 50, lapsSinceService: 12 }) === 12 && C.sinceOf({ lapsDriven: 50, lapsSinceService: 0 }) === 0);
ok('...a car from before it was counted has had no service: every lap it has driven', C.sinceOf({ lapsDriven: 50 }) === 50 && C.sinceOf({ lapsDriven: 50, lapsSinceService: '' }) === 50 && C.sinceOf({ lapsDriven: 50, lapsSinceService: null }) === 50 && C.sinceOf({ lapsDriven: 50, lapsSinceService: 'x' }) === 50 && C.sinceOf({}) === 0 && C.sinceOf(null) === 0);
ok('...never below 0', C.sinceOf({ lapsDriven: 50, lapsSinceService: -3 }) === 0);

// ---- the service interval
ok('the service interval is a number of laps; empty, 0, a negative number or text means none', C.intervalOf({ serviceInterval: 300 }) === 300 && C.intervalOf({ serviceInterval: '250' }) === 250 && C.intervalOf({ serviceInterval: 99.9 }) === 99
  && [{}, null, { serviceInterval: '' }, { serviceInterval: 0 }, { serviceInterval: -5 }, { serviceInterval: 'abc' }, { serviceInterval: null }, { serviceInterval: 0.5 }].every(c => C.intervalOf(c) === 0));
{ const s = C.status({ serviceInterval: 300, lapsSinceService: 120 });
  ok('the status: the interval, the laps since, the laps to go, and not due yet', s.interval === 300 && s.since === 120 && s.left === 180 && s.due === false); }
{ const s = C.status({ serviceInterval: 300, lapsSinceService: 300 });
  ok('...due when the laps since the last service reach the interval (exactly 300 of 300 is due)', s.due === true && s.left === 0); }
{ const s = C.status({ serviceInterval: 300, lapsSinceService: 299 }); ok('...299 of 300 is not due yet', s.due === false && s.left === 1); }
{ const s = C.status({ serviceInterval: 300, lapsSinceService: 312 }); ok('...past it: due, and the laps to go are negative', s.due === true && s.left === -12); }
{ const s = C.status({ lapsSinceService: 5000 }); ok('without an interval nothing is ever due, and there are no laps to go', s.interval === 0 && s.due === false && s.left === null && s.since === 5000); }
{ const s = C.status({ serviceInterval: 300, lapsSinceService: 312 }, 0); ok('the laps since can be given by hand (the form after Reset says 0)', s.since === 0 && s.due === false && s.left === 300); }
{ const s = C.status({ serviceInterval: '40' }, '7'); ok('...as text from the form too, and a value that is not a number is 0', s.since === 7 && s.left === 33 && C.status({ serviceInterval: 5 }, 'x').since === 0 && C.status({ serviceInterval: 5 }, -3).since === 0); }
{ const s = C.status({ serviceInterval: 300, lapsDriven: 80 }); ok('a car that was never counted since a service: all its laps count', s.since === 80 && s.left === 220); }

// ---- the words
ok('the words: no interval', C.note(C.status({ lapsDriven: 5 })) === 'No service interval is set.');
ok('...laps to go', C.note(C.status({ serviceInterval: 300, lapsSinceService: 120 })) === '180 passes to go until the next service (the interval is 300 passes).');
ok('...one lap to go and an interval of one lap say lap, not laps', C.note(C.status({ serviceInterval: 1, lapsSinceService: 0 })) === '1 pass to go until the next service (the interval is 1 pass).');
ok('...due, exactly', C.note(C.status({ serviceInterval: 300, lapsSinceService: 300 })) === 'Service due: 300 passes since the last service, the interval is 300 passes.');
ok('...due and over', C.note(C.status({ serviceInterval: 300, lapsSinceService: 312 })) === 'Service due: 312 passes since the last service, the interval is 300 passes (12 passes over).');
ok('...one lap over', C.note(C.status({ serviceInterval: 300, lapsSinceService: 301 })).endsWith('(1 pass over).'));
ok('...big numbers have a thousands separator', C.note(C.status({ serviceInterval: 12000, lapsSinceService: 1000 })) === '11,000 passes to go until the next service (the interval is 12,000 passes).');

// ---- which laps count since the last service
const car = { serviceDate: '2026-03-01T12:00:00.000Z' };
ok('a car that was never serviced counts every lap', C.afterService({}, { date: '2020-01-01T00:00:00Z' }) === true && C.afterService({ serviceDate: '' }, { date: '2020-01-01T00:00:00Z' }) === true && C.afterService(null, {}) === true && C.afterService({ serviceDate: 'nonsense' }, { date: '2020-01-01T00:00:00Z' }) === true);
ok('a lap of a session saved after the service counts', C.afterService(car, { date: '2026-03-01T12:00:00.001Z' }) === true && C.afterService(car, { date: '2026-04-01T00:00:00Z' }) === true);
ok('a lap from before the service does not, and neither does one from that very moment', C.afterService(car, { date: '2026-02-28T23:59:59Z' }) === false && C.afterService(car, { date: '2026-03-01T12:00:00.000Z' }) === false);
ok('a lap without a date is not known to be older, so it counts, unless the session has a date to use', C.afterService(car, {}) === true && C.afterService(car, {}, '2026-01-01T00:00:00Z') === false && C.afterService(car, {}, '2026-05-01T00:00:00Z') === true && C.afterService(car, { date: '2026-05-01T00:00:00Z' }, '2020-01-01T00:00:00Z') === true && C.afterService(car, { date: '2020-01-01T00:00:00Z' }, '2026-05-01T00:00:00Z') === false);

// ---- 1.33.0: Services Done
ok('Services Done is the count that is kept (a whole number, never below 0)', C.servicesOf({ servicesDone: 3 }) === 3 && C.servicesOf({ servicesDone: '4' }) === 4 && C.servicesOf({ servicesDone: 2.9 }) === 2 && C.servicesOf({ servicesDone: -2 }) === 0 && C.servicesOf({ servicesDone: 0, serviceDate: '2026-03-01T12:00:00.000Z' }) === 0);
ok('...a car that was serviced before the count existed has had one service (its date tells), and a car never serviced none', C.servicesOf({ serviceDate: '2026-03-01T12:00:00.000Z' }) === 1 && C.servicesOf({ serviceDate: '2026-03-01T12:00:00.000Z', servicesDone: '' }) === 1 && C.servicesOf({}) === 0 && C.servicesOf({ serviceDate: '' }) === 0 && C.servicesOf({ serviceDate: 'nonsense' }) === 0 && C.servicesOf(null) === 0 && C.servicesOf(undefined) === 0);

// ---- 1.34.0: the cars for the Service Due card of Home
{ const cars = [{ id: 'a', brand: 'Audi', serviceInterval: 200, lapsSinceService: 200 }, { id: 'p', brand: 'Porsche', serviceInterval: 300, lapsSinceService: 342, picture: 'data:image/png;base64,P' }, { id: 'l', brand: 'Lola', serviceInterval: 300, lapsSinceService: 278 },
    { id: 'n', brand: 'Ninco', serviceInterval: 300, lapsSinceService: 270 }, { id: 'f', brand: 'Fresh', serviceInterval: 300, lapsSinceService: 100 }, { id: 'x', brand: 'NoInterval', lapsSinceService: 900 }, { id: 'z', serviceInterval: 100, lapsSinceService: 500 }, { id: 'b', brand: 'Bmw', serviceInterval: 300, lapsSinceService: 342 }, null];
  const name = (c: SF.Slotcar) => c.brand || '', pic = (c: SF.Slotcar) => c.picture || '', list = (soon?: string | number) => C.dueList({ cars, name, picture: pic, soon });
  ok('the cars that are due first, the one with the most laps over first (Bmw and Porsche with 42 over, by name; then Audi, due now), then the cars coming up, the fewest laps to go first (Lola 22, Ninco 30)', list(10).map((r: CarDueRow) => r.name).join() === 'Bmw,Porsche,Audi,Lola,Ninco');
  ok('...with 10% of the interval: 22 laps to go of 300 is coming up, 30 to go is exactly 10% and is too, 100 to go is not', list(10).map((r: CarDueRow) => r.name).join() === 'Bmw,Porsche,Audi,Lola,Ninco' && !list(10).some((r: CarDueRow) => r.name === 'Fresh'));
  ok('...with 5% only the cars that are due (15 laps is the most to go): Lola with 22 to go is not coming up', list(5).map((r: CarDueRow) => r.name).join() === 'Bmw,Porsche,Audi');
  ok('...with 0 (Due only) the cars that are due, and nothing else; text, nothing or a negative percent is 0', list(0).map((r: CarDueRow) => r.name).join() === 'Bmw,Porsche,Audi' && list(undefined).length === 3 && list('abc').length === 3 && list(-20).length === 3 && C.dueList({ cars, name, picture: pic }).length === 3);
  ok('...a bigger percent lets more cars in (25%: 75 laps to go of 300; Fresh has 200 to go, so not yet; 70% lets it in)', list(25).length === 5 && list(70).map((r: CarDueRow) => r.name).join() === 'Bmw,Porsche,Audi,Lola,Ninco,Fresh');
  const r = Object.fromEntries(list(10).map((x: CarDueRow) => [x.name, x]));
  ok('...each car has its id, name, picture, interval, laps since, laps to go, laps over and whether it is due (a car coming up has 0 over)', r.Porsche.carId === 'p' && r.Porsche.picture === 'data:image/png;base64,P' && r.Porsche.interval === 300 && r.Porsche.since === 342 && r.Porsche.left === -42 && r.Porsche.over === 42 && r.Porsche.due === true
    && r.Audi.over === 0 && r.Audi.left === 0 && r.Audi.due === true && r.Lola.carId === 'l' && r.Lola.left === 22 && r.Lola.over === 0 && r.Lola.due === false && r.Lola.since === 278 && r.Lola.picture === '');
  ok('...a car without a service interval is never in it (900 laps and no interval), nor a car without a name, nor an empty place in the list', !list(100).some((x: CarDueRow) => x.carId === 'x' || x.carId === 'z') && list(100).length === 6);
  ok('...nothing at all, no cars or no way to name them: an empty list, not a crash', C.dueList().length === 0 && C.dueList({}).length === 0 && C.dueList({ cars: [] }).length === 0 && C.dueList({ cars, soon: 10 }).length === 0 && C.dueList({ cars: [{ id: 'a', serviceInterval: 5, lapsSinceService: 9 }], name: () => '' }).length === 0);
  ok('...a car that was never counted since a service has all its laps driven since it', C.dueList({ cars: [{ id: 'o', brand: 'Old', serviceInterval: 50, lapsDriven: 80 }], name }).map((x: CarDueRow) => x.since + ':' + x.over).join() === '80:30');
  ok('...a tie goes by name, a car that is due always before one that is coming up', C.dueList({ cars: [{ id: '1', brand: 'Zed', serviceInterval: 10, lapsSinceService: 10 }, { id: '2', brand: 'Abe', serviceInterval: 10, lapsSinceService: 10 }, { id: '3', brand: 'Mid', serviceInterval: 100, lapsSinceService: 99 }], name, soon: 10 }).map((x: CarDueRow) => x.name).join() === 'Abe,Zed,Mid');
}

console.log(fails ? fails + ' CAR STATISTICS TESTS FAILED' : 'ALL CAR STATISTICS TESTS PASSED'); process.exit(fails ? 1 : 0);
