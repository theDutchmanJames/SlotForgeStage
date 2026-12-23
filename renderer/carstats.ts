// Slotcar statistics (1.30.0): the numbers in the Statistics folder of a slotcar in the Database.
//  - Service Interval: the number of laps after which the car needs servicing (a setting of the car; empty = no interval).
//  - Laps Driven: every lap saved with the car (counted by the database, as before).
//  - Laps Since Last Interval: the laps saved since the car was last serviced (also counted by the database; Reset in the form starts again at 0 and notes the date).
//  - Mileage: the distance the car has driven, worked out as the Car Mileage card of Home does (the laps that count, times the length of the lane of every lap).
// 1.33.0: Services Done (kept: a count of the Resets), and worked out from the laps, the sessions and the tracks each time (not kept, so they always match your races): Mileage Since Last Service, Last Driven,
// Sessions Driven, Wins, Deslots, Fastest Lap Ever and the laps, best lap and average lap per track (see details()).
// 1.34.0: dueList() for the Service Due card on Home.
// Pure: it only works out numbers and text, so it can be tested without a screen. The database (db.js) and the form (database.js) both use it.
// a slotcar as these sums read it: its fields and the statistics kept with it (the counts are numbers, or the text of one)
type CarStatsCar =
  | {
      id?: string;
      lapsDriven?: unknown;
      lapsSinceService?: unknown;
      serviceInterval?: unknown;
      serviceDate?: string;
      servicesDone?: unknown;
      picture?: unknown;
    }
  | null
  | undefined;
const CarStatsLib = (function (root: any) {
  // any: the page's global object (window), given CarStats below
  const whole = (v: unknown): number | null => {
    const n = Math.floor(Number(v));
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? null : n;
  };
  const lapsDriven = (car: CarStatsCar): number => Math.max(0, whole(car && car.lapsDriven) || 0);
  // the laps since the last service; a car that was never counted that way (from before 1.30.0) has had no service yet, so that is every lap it has driven
  const sinceOf = (car: CarStatsCar): number => {
    const n = whole(car && car.lapsSinceService);
    return n === null ? lapsDriven(car) : Math.max(0, n);
  };
  // the service interval in laps, 0 for none (empty, zero, negative or not a number)
  const intervalOf = (car: CarStatsCar): number => {
    const n = whole(car && car.serviceInterval);
    return n !== null && n > 0 ? n : 0;
  };
  // { interval, since, left (laps to go, a negative number when it is overdue; null without an interval), due }
  const status = (car: CarStatsCar, sinceOverride?: unknown) => {
    const interval = intervalOf(car),
      since = sinceOverride === undefined ? sinceOf(car) : Math.max(0, whole(sinceOverride) || 0);
    return { interval, since, left: interval ? interval - since : null, due: interval > 0 && since >= interval };
  };
  const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
  // what the form says about it, in words
  const note = (st: { interval: number; since: number; left: number | null; due: boolean }): string =>
    !st.interval
      ? 'No service interval is set.'
      : st.due
        ? `Service due: ${plural(st.since, 'pass', 'passes')} since the last service, the interval is ${plural(st.interval, 'pass', 'passes')}${st.left! < 0 ? ` (${plural(-st.left!, 'pass', 'passes')} over)` : ''}.`
        : `${plural(st.left!, 'pass', 'passes')} to go until the next service (the interval is ${plural(st.interval, 'pass', 'passes')}).`;
  // Does a lap count for the laps since the last service? A lap of a session that was saved after the car was serviced does (a car that was never serviced counts every lap).
  // A lap without a date counts too: it is not known to be older.
  const afterService = (car: CarStatsCar, lap: Partial<SF.LapFields> | null | undefined, fallbackDate?: string): boolean => {
    const at = Date.parse((car && car.serviceDate)!);
    if (!Number.isFinite(at)) return true;
    return !(Date.parse(((lap && lap.date) || fallbackDate)!) <= at);
  };
  // how many times the car was serviced: the count that is kept (Services Done), and for a car that was serviced before the count existed, the one service its date tells of
  const servicesOf = (car: CarStatsCar): number => {
    const n = whole(car && car.servicesDone);
    return n !== null ? Math.max(0, n) : Number.isFinite(Date.parse((car && car.serviceDate)!)) ? 1 : 0;
  };
  // The slotcars that need servicing, or soon will (1.34.0, the Home card Service Due).
  // ctx: { cars, name(car) -> text, picture(car) -> a picture or '', soon (a percent: 0 = only the cars that are due; otherwise a car with that percent of its interval or less to go is coming up) }
  // -> [{ carId, name, picture, interval, since, left, over (laps past the interval, 0 when not due), due }] the cars that are due first (the most laps over first), then the ones coming up
  // (the fewest laps to go first); a tie goes by name. A car without a service interval is never in it, nor a car without a name.
  function dueList(
    ctx:
      | { cars?: CarStatsCar[]; name?: (car: CarStatsCar) => string; picture?: (car: CarStatsCar) => string; soon?: unknown }
      | null
      | undefined
  ) {
    const soon = Math.max(0, Number(ctx && ctx.soon) || 0),
      out: {
        carId: string | undefined;
        name: string;
        picture: string;
        interval: number;
        since: number;
        left: number | null;
        over: number;
        due: boolean;
      }[] = [];
    ((ctx && ctx.cars) || []).forEach(car => {
      if (!car) return;
      const st = status(car),
        name = (ctx!.name && ctx!.name(car)) || '';
      if (!st.interval || !name) return;
      if (!st.due && !(st.left! <= (st.interval * soon) / 100)) return;
      out.push({
        carId: car.id,
        name,
        picture: (ctx!.picture && ctx!.picture(car)) || '',
        interval: st.interval,
        since: st.since,
        left: st.left,
        over: st.due ? st.since - st.interval : 0,
        due: st.due
      });
    });
    return out.sort(
      (a, b) =>
        (b.due as any) - (a.due as any) || (a.due ? b.over - a.over : a.left! - b.left!) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) // any: a boolean; any: another (subtracted: a car that is due goes first)
    );
  }
  const api = { lapsDriven, sinceOf, intervalOf, status, note, afterService, servicesOf, dueList };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CarStats = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarStats: typeof CarStatsLib;
