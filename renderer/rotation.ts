// Rotation setups (1.6.0): a heat plan that you make yourself. Which participant races in which heat and in which lane is not generated from the
// race setup but drawn by hand in Race Setup > Rotation Setups, saved, and chosen in a race setup. Pure: no screen in here (the editor is in editor.js).
// A rotation is built on participant NUMBERS (participant 1, 2, 3...), the same ones the Home tab shows, because the drivers are chosen on Home just
// before the race. A participant can have a name (a hint for you; Home can pick the drivers with those names).
//   { name, note, participants, lanes, names: [text per participant], groups: [{ name, members: [participant numbers] }],
//     heats: [{ label, locked, places: [{ p, lane }] }] }       (p and lane are counted from 0)
// Every change gives { rec } (a new rotation; the old one is not touched) or { error } (a sentence for the person).
const RotLib = (function (root: any) {
  // any: the page's global object (window), given Rot below
  const Heats = typeof module !== 'undefined' ? require!('./heats.js') : root.Heats;

  const LIMITS = { minP: 2, maxP: 64, maxLanes: 8, maxHeats: 200, maxGroups: 20, name: 40, label: 30, person: 30, note: 200 };
  const int = (v: string | number | undefined, d: number, lo: number, hi: number) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
  };
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
  const shuffled = <T>(list: T[], rnd: () => number) => {
    const x = [...list];
    for (let i = x.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [x[i], x[j]] = [x[j], x[i]];
    }
    return x;
  };

  // A rotation in its proper form: numbers kept inside their limits, places that do not exist thrown away, a participant and a lane used once per heat.
  // edit: the rotation is being edited, so a text keeps the spaces typed so far and may be empty.
  function clean(src: any, edit?: boolean): SF.RotationRec {
    // any: a rotation as saved or imported, checked field by field below
    const s = src && typeof src === 'object' ? src : {};
    const t = (v: string | undefined, max: number, d: string) => {
      const x = String(v === undefined || v === null ? '' : v);
      return (edit ? x : x.trim()).slice(0, max) || d;
    };
    const n = int(s.participants, 8, LIMITS.minP, LIMITS.maxP),
      lanes = int(s.lanes, 4, 1, LIMITS.maxLanes);
    const validP = (p: number) => Number.isInteger(p) && p >= 0 && p < n;
    const names = Array.from({ length: n }, (_, i) => t(Array.isArray(s.names) ? s.names[i] : '', LIMITS.person, ''));
    const heats = (Array.isArray(s.heats) ? s.heats : []).slice(0, LIMITS.maxHeats).map((h: any) => {
      // any: a heat as saved, checked below
      const seenP = new Set(),
        seenL = new Set(),
        places = [];
      for (const e of h && Array.isArray(h.places) ? h.places : []) {
        if (!e || !validP(e.p) || !Number.isInteger(e.lane) || e.lane < 0 || e.lane >= lanes || seenP.has(e.p) || seenL.has(e.lane))
          continue;
        seenP.add(e.p);
        seenL.add(e.lane);
        places.push({ p: e.p, lane: e.lane });
      }
      places.sort((a, b) => a.lane - b.lane);
      return { label: t(h && h.label, LIMITS.label, ''), locked: !!h && h.locked === true, places };
    });
    const groups = (Array.isArray(s.groups) ? s.groups : []).slice(0, LIMITS.maxGroups).map((g: any, i: number) => {
      // any: a group as saved, checked below
      const seen = new Set(),
        members = [];
      for (const p of g && Array.isArray(g.members) ? g.members : [])
        if (validP(p) && !seen.has(p)) {
          seen.add(p);
          members.push(p);
        }
      return { name: t(g && g.name, LIMITS.label, edit ? '' : 'Group ' + (i + 1)), members: members.sort((a, b) => a - b) };
    });
    return {
      name: t(s.name, LIMITS.name, edit ? '' : 'Rotation'),
      note: t(s.note, LIMITS.note, ''),
      participants: n,
      lanes,
      names,
      groups,
      heats,
      ...(s.participantsAre === 'teams' ? { participantsAre: 'teams' } : {}),
      ...(typeof s.trackId === 'string' && s.trackId ? { trackId: s.trackId.slice(0, 80) } : {}) // (2.4.0: the track its lanes come from)
    };
  }
  const done = (r: SF.RotationRec) => ({ rec: clean(r, true) });

  // The text for a participant: the name when it has one, otherwise "Participant 3" (short: "P3").
  // (1.8.0: the participants of a rotation are drivers, or teams: the numbers are the same, only the words change)
  const isTeams = (rec: SF.RotationRec) => !!rec && rec.participantsAre === 'teams';
  const own = (rec: SF.RotationRec, p: number) => String((rec.names && rec.names[p]) || '').trim();
  const nameOf = (rec: SF.RotationRec, p: number) => own(rec, p) || (isTeams(rec) ? 'Team ' : 'Participant ') + (p + 1);
  const shortOf = (rec: SF.RotationRec, p: number) => own(rec, p) || (isTeams(rec) ? 'T' : 'P') + (p + 1);

  // ---- making one ----
  // A new rotation: everybody races once, in heats that are as even as can be (9 participants on 4 lanes: 3 heats of 3).
  function blank(n: number, lanes: number, name?: string) {
    n = int(n, 8, LIMITS.minP, LIMITS.maxP);
    lanes = int(lanes, 4, 1, LIMITS.maxLanes);
    const count = Math.ceil(n / lanes),
      base = Math.floor(n / count),
      extra = n % count,
      heats = [];
    let next = 0;
    for (let h = 0; h < count; h++) {
      const size = base + (h < extra ? 1 : 0);
      heats.push({ label: '', locked: false, places: Array.from({ length: size }, (_, k) => ({ p: next++, lane: k })) });
    }
    return clean({ name: name || 'New rotation', participants: n, lanes, heats }, true);
  }
  // Start from one of the plans the race setup can make (shuffled, the same number of heats for everyone, round robin, lane rotation). Replaces all heats (also locked ones).
  // opts: { plan, heats, each, even }
  function generate(rec: SF.RotationRec, opts: { plan?: string; heats?: number; each?: number; even?: boolean } | null, seed?: number) {
    const o = opts || {},
      plan = Heats.PLANS.includes(o.plan) ? o.plan : 'manual';
    const sched = Heats.plan({
      count: rec.participants,
      lanes: rec.lanes,
      setup: { heatPlan: plan, heats: o.heats, heatsEach: o.each, heatEven: o.even ? 'yes' : 'no', heatSeeding: 'random' },
      seed: seed || Heats.newSeed()
    });
    if (!sched.length) return { error: 'No heats could be made.' };
    if (sched.length > LIMITS.maxHeats) return { error: `That makes ${sched.length} heats. The most is ${LIMITS.maxHeats}.` };
    return done({
      ...rec,
      heats: sched.map((h: SF.HeatPlace[]) => ({
        label: '',
        locked: false,
        places: h.map((e: SF.HeatPlace) => ({ p: e.p, lane: e.lane }))
      }))
    });
  }
  // The number of participants or lanes changes: places that no longer exist go. dropped: how many places went (the screen asks first when it is more than none).
  function resize(rec: SF.RotationRec, participants: number, lanes: number) {
    const next = clean({ ...rec, participants, lanes }, true),
      count = (r: SF.RotationRec) => r.heats.reduce((t: number, h: SF.RotationHeat) => t + h.places.length, 0);
    return { rec: next, dropped: count(rec) - count(next) };
  }

  // One more participant (1.45.0), or several: they get the next numbers, are in no heat yet and have no name. The numbers of the others stay as they are.
  const word = (rec: SF.RotationRec) => (isTeams(rec) ? 'teams' : 'participants');
  function addParticipants(rec: SF.RotationRec, count?: string | number) {
    const k = count === undefined ? 1 : Math.floor(Number(count));
    if (!(k >= 1)) return { error: 'Add at least one.' };
    if (rec.participants + k > LIMITS.maxP) return { error: `A rotation holds at most ${LIMITS.maxP} ${word(rec)}.` };
    return { rec: clean({ ...rec, participants: rec.participants + k }, true), dropped: 0 };
  }
  // Takes participant p out (1.45.0): p goes out of every heat (a locked heat too: p no longer exists), out of the groups, and the name goes. The participants after p move up
  // one number, with their places, names and groups. dropped: in how many heats p was (the screen asks first when it is more than none).
  function removeParticipant(rec: SF.RotationRec, p: number) {
    if (!(Number.isInteger(p) && p >= 0 && p < rec.participants)) return { error: 'That participant does not exist.' };
    if (rec.participants <= LIMITS.minP) return { error: `A rotation needs at least ${LIMITS.minP} ${word(rec)}.` };
    const up = (q: number) => (q > p ? q - 1 : q),
      next = clone(rec);
    let dropped = 0;
    next.participants = rec.participants - 1;
    next.names = (rec.names || []).filter((_: string, i: number) => i !== p);
    next.heats = rec.heats.map(h => ({
      ...h,
      places: h.places
        .filter((e: SF.HeatSlot) => {
          if (e.p === p) {
            dropped++;
            return false;
          }
          return true;
        })
        .map((e: SF.HeatSlot) => ({ p: up(e.p), lane: e.lane }))
    }));
    next.groups = rec.groups.map(g => ({ ...g, members: g.members.filter((m: number) => m !== p).map(up) }));
    return { rec: clean(next, true), dropped };
  }

  // ---- changing places ----
  const heatAt = (rec: SF.RotationRec, i: number) => (Number.isInteger(i) && i >= 0 && i < rec.heats.length ? rec.heats[i] : null);
  const laneOk = (rec: SF.RotationRec, l: number) => Number.isInteger(l) && l >= 0 && l < rec.lanes;
  const locked = (i: number) => ({ error: `Heat ${i + 1} is locked. Unlock it first to change it.` });

  // Puts participant p in a place (and takes p out of any other lane of that heat). p = null empties the place.
  function place(rec: SF.RotationRec, heat: number, lane: number, p: number | null) {
    const h = heatAt(rec, heat);
    if (!h || !laneOk(rec, lane)) return { error: 'That place is not in the rotation.' };
    if (h.locked) return locked(heat);
    if (p !== null && !(Number.isInteger(p) && p >= 0 && p < rec.participants)) return { error: 'That participant does not exist.' };
    const next = clone(rec),
      x = next.heats[heat];
    x.places = x.places.filter((e: SF.HeatSlot) => e.lane !== lane && e.p !== p);
    if (p !== null) x.places.push({ p, lane });
    return done(next);
  }
  // Two places swap (a and b are { heat, lane }); a place can be empty, then the participant of the other place moves there.
  function swap(rec: SF.RotationRec, a: SF.RotationSpot, b: SF.RotationSpot) {
    const ha = a && heatAt(rec, a.heat),
      hb = b && heatAt(rec, b.heat);
    if (!ha || !hb || !laneOk(rec, a.lane) || !laneOk(rec, b.lane)) return { error: 'That place is not in the rotation.' };
    if (a.heat === b.heat && a.lane === b.lane) return { error: 'Those are the same place.' };
    if (ha.locked) return locked(a.heat);
    if (hb.locked) return locked(b.heat);
    const at = (h: SF.RotationHeat, l: number) => h.places.find((e: SF.HeatSlot) => e.lane === l) || null,
      ea = at(ha, a.lane),
      eb = at(hb, b.lane);
    if (!ea && !eb) return { error: 'Both places are empty.' };
    const next = clone(rec),
      xa = next.heats[a.heat],
      xb = next.heats[b.heat];
    xa.places = xa.places.filter((e: SF.HeatSlot) => e.lane !== a.lane);
    xb.places = xb.places.filter((e: SF.HeatSlot) => e.lane !== b.lane);
    if (ea) xb.places.push({ p: ea.p, lane: b.lane });
    if (eb) xa.places.push({ p: eb.p, lane: a.lane });
    for (const x of new Set([xa, xb]))
      if (new Set(x.places.map((e: SF.HeatSlot) => e.p)).size !== x.places.length)
        return { error: 'That would put a participant in the same heat twice.' };
    return done(next);
  }
  // A whole group in one heat: the members take lane 1, 2, 3... in the order of their numbers, and the other places of the heat are emptied.
  function assignGroup(rec: SF.RotationRec, heat: number, group: number) {
    const h = heatAt(rec, heat),
      g = rec.groups[group];
    if (!h) return { error: 'That heat is not in the rotation.' };
    if (!g) return { error: 'That group does not exist.' };
    if (h.locked) return locked(heat);
    if (!g.members.length) return { error: `The group "${g.name || 'Group ' + (group + 1)}" has no participants yet.` };
    if (g.members.length > rec.lanes)
      return {
        error: `The group "${g.name || 'Group ' + (group + 1)}" has ${g.members.length} participants, and a heat holds only ${rec.lanes}.`
      };
    const next = clone(rec);
    next.heats[heat].places = g.members.map((p: number, k: number) => ({ p, lane: k }));
    return done(next);
  }

  // ---- changing heats ----
  const mapHeats = (rec: SF.RotationRec, f: (hs: SF.RotationHeat[]) => SF.RotationHeat[]) => {
    const next = clone(rec);
    next.heats = f(next.heats);
    return done(next);
  };
  function addHeat(rec: SF.RotationRec) {
    if (rec.heats.length >= LIMITS.maxHeats) return { error: `A rotation holds at most ${LIMITS.maxHeats} heats.` };
    return mapHeats(rec, hs => [...hs, { label: '', locked: false, places: [] }]);
  }
  // A new heat for the participants who race no heat (1.14.0): the first ones that fit in the lanes, in the order of their numbers, in lane 1, 2, 3...
  function addHeatFor(rec: SF.RotationRec, ps: unknown) {
    if (rec.heats.length >= LIMITS.maxHeats) return { error: `A rotation holds at most ${LIMITS.maxHeats} heats.` };
    const who = [...new Set((Array.isArray(ps) ? ps : []).filter(p => Number.isInteger(p) && p >= 0 && p < rec.participants))]
      .sort((a, b) => a - b)
      .slice(0, rec.lanes);
    if (!who.length) return { error: 'There is nobody to put in a heat.' };
    return mapHeats(rec, hs => [...hs, { label: '', locked: false, places: who.map((p, k) => ({ p, lane: k })) }]);
  }
  function removeHeat(rec: SF.RotationRec, i: number) {
    const h = heatAt(rec, i);
    if (!h) return { error: 'That heat is not in the rotation.' };
    if (h.locked) return locked(i);
    return mapHeats(rec, hs => hs.filter((_, n: number) => n !== i));
  }
  // A copy of a heat straight after it (not locked).
  function duplicateHeat(rec: SF.RotationRec, i: number) {
    const h = heatAt(rec, i);
    if (!h) return { error: 'That heat is not in the rotation.' };
    if (rec.heats.length >= LIMITS.maxHeats) return { error: `A rotation holds at most ${LIMITS.maxHeats} heats.` };
    return mapHeats(rec, hs => {
      const copy = clone(hs[i]);
      copy.locked = false;
      hs.splice(i + 1, 0, copy);
      return hs;
    });
  }
  function clearHeat(rec: SF.RotationRec, i: number) {
    const h = heatAt(rec, i);
    if (!h) return { error: 'That heat is not in the rotation.' };
    if (h.locked) return locked(i);
    return mapHeats(rec, hs => {
      hs[i].places = [];
      return hs;
    });
  }
  // A heat moves one place up (dir -1) or down (dir 1). A locked heat stays where it is, and a heat does not move past a locked heat.
  function moveHeat(rec: SF.RotationRec, i: number, dir: number) {
    const h = heatAt(rec, i),
      j = i + (dir < 0 ? -1 : 1),
      o = heatAt(rec, j);
    if (!h) return { error: 'That heat is not in the rotation.' };
    if (!o) return { error: dir < 0 ? 'This is the first heat.' : 'This is the last heat.' };
    if (h.locked) return locked(i);
    if (o.locked) return locked(j);
    return mapHeats(rec, hs => {
      [hs[i], hs[j]] = [hs[j], hs[i]];
      return hs;
    });
  }
  // A heat is dragged to another position (1.16.0): the same as moving it up or down one step at a time, so it does not move past a locked heat either.
  function moveHeatTo(rec: any, from: number, to: number) {
    // any: the rotation being edited (as place above)
    const h = heatAt(rec, from),
      o = heatAt(rec, to);
    if (!h || !o) return { error: 'That heat is not in the rotation.' };
    if (from === to) return { error: 'That heat is there already.' };
    if (h.locked) return locked(from);
    for (let k = Math.min(from, to); k <= Math.max(from, to); k++) if (k !== from && rec.heats[k].locked) return locked(k);
    return mapHeats(rec, hs => {
      const [x] = hs.splice(from, 1);
      hs.splice(to, 0, x);
      return hs;
    });
  }
  function setLabel(rec: SF.RotationRec, i: number, label: string | null) {
    if (!heatAt(rec, i)) return { error: 'That heat is not in the rotation.' };
    return mapHeats(rec, hs => {
      hs[i].label = String(label === undefined || label === null ? '' : label);
      return hs;
    });
  }
  function setLocked(rec: SF.RotationRec, i: number, on: string | boolean) {
    if (!heatAt(rec, i)) return { error: 'That heat is not in the rotation.' };
    return mapHeats(rec, hs => {
      hs[i].locked = !!on;
      return hs;
    });
  }
  // The heats that are not locked take the free positions in another order; locked heats stay where they are.
  const reorder = (rec: SF.RotationRec, f: (list: SF.RotationHeat[]) => SF.RotationHeat[]) =>
    mapHeats(rec, hs => {
      const free = hs.map((h, i: number) => (h.locked ? -1 : i)).filter((i: number) => i >= 0),
        order = f(free.map((i: number) => hs[i]));
      free.forEach((i: number, n: number) => {
        hs[i] = order[n];
      });
      return hs;
    });
  const shuffleOrder = (rec: SF.RotationRec, seed?: number) => reorder(rec, list => shuffled(list, Heats.makeRng(seed || Heats.newSeed())));
  const reverseOrder = (rec: SF.RotationRec) => reorder(rec, list => list.slice().reverse());
  // Inside every heat that is not locked, the participants stand in other lanes (of the lanes that heat uses).
  function shuffleLanes(rec: SF.RotationRec, seed?: number) {
    const rnd = Heats.makeRng(seed || Heats.newSeed());
    return mapHeats(rec, hs => {
      hs.forEach(h => {
        if (h.locked || h.places.length < 2) return;
        const lanes = h.places.map((e: SF.HeatSlot) => e.lane),
          mix = shuffled(
            h.places.map((e: SF.HeatSlot) => e.p),
            rnd
          );
        h.places = lanes.map((l: number, n: number) => ({ p: mix[n], lane: l }));
      });
      return hs;
    });
  }
  // The lanes of the heats that are not locked are given out again, so that every participant drives in every lane about equally often (who races in which heat stays as it is).
  function evenLanes(rec: SF.RotationRec, seed?: number) {
    const idx = rec.heats.map((h, i: number) => (h.locked || !h.places.length ? -1 : i)).filter((i: number) => i >= 0);
    if (!idx.length) return { error: 'There are no heats to change.' };
    const groups = idx.map((i: number) => rec.heats[i].places.map((e: SF.HeatSlot) => e.p)),
      out = Heats.assignLanes(groups, rec.lanes, Heats.makeRng(seed || Heats.newSeed()));
    return mapHeats(rec, hs => {
      idx.forEach((i: number, n: number) => {
        hs[i].places = out[n].map((e: SF.HeatSlot) => ({ p: e.p, lane: e.lane }));
      });
      return hs;
    });
  }

  // ---- names and groups ----
  // The participants are drivers (chosen on Home) or teams (a team and a car are chosen on Home; the drivers of the team take turns in the heats).
  function setParticipantsAre(rec: SF.RotationRec, kind: string) {
    if (kind !== 'drivers' && kind !== 'teams') return { error: 'The participants are drivers or teams.' };
    const next = clone(rec);
    if (kind === 'teams') next.participantsAre = 'teams';
    else delete next.participantsAre;
    return done(next);
  }
  function setName(rec: SF.RotationRec, p: number, name?: string | null) {
    if (!(Number.isInteger(p) && p >= 0 && p < rec.participants)) return { error: 'That participant does not exist.' };
    const next = clone(rec);
    next.names[p] = String(name === undefined || name === null ? '' : name);
    return done(next);
  }
  function addGroup(rec: SF.RotationRec) {
    if (rec.groups.length >= LIMITS.maxGroups) return { error: `A rotation holds at most ${LIMITS.maxGroups} groups.` };
    const next = clone(rec);
    next.groups.push({ name: 'Group ' + (rec.groups.length + 1), members: [] });
    return done(next);
  }
  function removeGroup(rec: SF.RotationRec, i: number) {
    if (!rec.groups[i]) return { error: 'That group does not exist.' };
    const next = clone(rec);
    next.groups.splice(i, 1);
    return done(next);
  }
  function renameGroup(rec: SF.RotationRec, i: number, name?: string | null) {
    if (!rec.groups[i]) return { error: 'That group does not exist.' };
    const next = clone(rec);
    next.groups[i].name = String(name === undefined || name === null ? '' : name);
    return done(next);
  }
  // A participant is in the group or not (a participant can be in several groups).
  function toggleMember(rec: SF.RotationRec, i: number, p: number) {
    if (!rec.groups[i]) return { error: 'That group does not exist.' };
    if (!(Number.isInteger(p) && p >= 0 && p < rec.participants)) return { error: 'That participant does not exist.' };
    const next = clone(rec),
      m = next.groups[i].members,
      at = m.indexOf(p);
    if (at >= 0) m.splice(at, 1);
    else m.push(p);
    return done(next);
  }

  // ---- using one ----
  // The heats as the race needs them. absent: participants who are not here today (their places stay empty and the participants after them move up in number);
  // a heat with nobody left is left out. Gives { schedule: [[{ p, lane }]], keep: the participants who are here (old numbers, in order), labels, heatNos: the heat number in the rotation }.
  function scheduleFor(rec: SF.RotationRec, absent: number[] | null | undefined) {
    const gone = new Set((absent || []).filter(Number.isInteger)),
      keep = [];
    for (let p = 0; p < rec.participants; p++) if (!gone.has(p)) keep.push(p);
    const at = new Map(keep.map((p, i) => [p, i])),
      schedule: SF.HeatPlace[][] = [],
      labels: string[] = [],
      heatNos: number[] = [];
    rec.heats.forEach((h, i: number) => {
      const places = h.places.filter(e => at.has(e.p)).map(e => ({ p: at.get(e.p), lane: e.lane }));
      if (places.length) {
        schedule.push(places);
        labels.push(h.label || '');
        heatNos.push(i + 1);
      }
    });
    return { schedule, keep, labels, heatNos };
  }
  const lanesUsed = (rec: SF.RotationRec) =>
    rec.heats.reduce((m: number, h: SF.RotationHeat) => h.places.reduce((n: number, e: SF.HeatSlot) => Math.max(n, e.lane + 1), m), 0);
  // A key for the plan: the same key means the same heats (the Home tab keeps the changes you made by hand only for the same key).
  const signature = (rec: SF.RotationRec, absent: number[] | null | undefined) =>
    JSON.stringify([
      rec.participants,
      rec.lanes,
      rec.heats.map(h => h.places.map((e: SF.HeatSlot) => e.p + ':' + e.lane).join(',')),
      (absent || []).slice().sort((a: number, b: number) => a - b)
    ]);

  // What stops this rotation from being raced here? rows: the number of participants on Home; trackLanes: the lanes of the track; here: how many are here today.
  function problems(rec: SF.RotationRec, { rows, trackLanes, here }: { rows: number; trackLanes: number; here?: number }) {
    const out = [];
    if (rows !== rec.participants) out.push(`The rotation "${rec.name}" has ${rec.participants} participants and you have ${rows}.`);
    const used = lanesUsed(rec);
    if (trackLanes && used > trackLanes) {
      const hs = rec.heats.map((h, i) => (h.places.some(e => e.lane >= trackLanes) ? i + 1 : 0)).filter(Boolean);
      out.push(
        `The rotation uses lane ${used}, and this track has ${trackLanes} lanes (heat ${hs.slice(0, 5).join(', ')}${hs.length > 5 ? ' and more' : ''}).`
      );
    }
    if (!rec.heats.some(h => h.places.length)) out.push(`The rotation "${rec.name}" has no heats with participants.`);
    else if (here !== undefined && here < 2) out.push('At least two participants must be here.');
    return out;
  }

  // Participants whose name is the name of one driver: the driver ids per participant ('' when there is no match), and what was left over.
  // keysOf(driver): the texts that may match (the name as shown, the plain name).
  function matchDrivers<D extends { id: string }>(rec: SF.RotationRec, drivers: D[], keysOf: (d: D) => (string | undefined)[]) {
    const norm = (x?: string) =>
        String(x || '')
          .trim()
          .toLowerCase(),
      picks = [],
      missing: string[] = [],
      ambiguous: string[] = [];
    for (let p = 0; p < rec.participants; p++) {
      const nm = norm(rec.names[p]);
      if (!nm) {
        picks.push('');
        continue;
      }
      const hit = drivers.filter(d => keysOf(d).some((k?: string) => norm(k) === nm));
      if (hit.length === 1) picks.push(hit[0].id);
      else {
        picks.push('');
        (hit.length ? ambiguous : missing).push(rec.names[p].trim());
      }
    }
    return {
      picks,
      matched: picks.filter(Boolean).length,
      named: rec.names.filter((x: string) => String(x || '').trim()).length,
      missing,
      ambiguous
    };
  }

  // ---- what a rotation means ----
  const list = (items: number[] | string[], max = 8) =>
    items.length <= max ? items.join(', ') : items.slice(0, max).join(', ') + ` and ${items.length - max} more`;
  // Remarks for the editor: [{ level: 'warn' | 'info', kind (what it is about: none, empty, idle, lone, dup, range, equal, small, lanes, meet: 1.77.0, so the rail can tell which section it belongs to), text, fix? }]
  function check(rec: SF.RotationRec) {
    const out = [],
      sched = rec.heats.filter(h => h.places.length).map(h => h.places);
    if (!rec.heats.length) return [{ level: 'warn', kind: 'none', text: 'There are no heats yet. Add a heat, or start from a plan.' }];
    const empty = rec.heats.map((h, i: number) => (h.places.length ? 0 : i + 1)).filter(Boolean);
    if (empty.length)
      out.push({
        level: 'warn',
        kind: 'empty',
        text: `${empty.length === 1 ? 'Heat ' : 'Heats '}${list(empty)} ${empty.length === 1 ? 'is' : 'are'} empty and will be left out of the race.`
      });
    if (!sched.length) return out;
    const st = Heats.stats(sched, rec.participants, rec.lanes),
      idle = st.per.map((x: { heats: number }, p: number) => (x.heats ? '' : shortOf(rec, p))).filter(Boolean);
    const idleP = st.per.map((x: { heats: number }, p: number) => (x.heats ? -1 : p)).filter((p: number) => p >= 0); // (their numbers: the editor offers a heat for them)
    if (idle.length)
      out.push({
        level: 'warn',
        kind: 'idle',
        text: `${idle.length === 1 ? 'This participant races' : 'These participants race'} no heat: ${list(idle)}.`,
        fix: { kind: 'idle', ps: idleP }
      });
    const lone = rec.heats.map((h, i: number) => (h.places.length === 1 ? i + 1 : 0)).filter(Boolean);
    if (lone.length)
      out.push({
        level: 'warn',
        kind: 'lone',
        text: `${lone.length === 1 ? 'Heat ' : 'Heats '}${list(lone)} ${lone.length === 1 ? 'has' : 'have'} one car only.`
      });
    const first = new Set<number>();
    rec.names.forEach((nm: string, p: number) => {
      const k = nm.trim().toLowerCase(),
        at = rec.names.findIndex((x: string) => x.trim().toLowerCase() === k);
      if (k && at !== p) first.add(at);
    }); // (the first one who has a name that is used again)
    const dup = [...first].sort((a, b) => a - b).map(i => rec.names[i].trim());
    if (dup.length)
      out.push({
        level: 'warn',
        kind: 'dup',
        text: `${dup.length === 1 ? 'The name' : 'The names'} ${list(dup.map(x => `"${x}"`))} ${dup.length === 1 ? 'is' : 'are'} used twice.`
      });
    const raced = st.per.filter((x: { heats: number }) => x.heats > 0);
    if (raced.length && st.minHeats !== st.maxHeats && !idle.length)
      out.push({
        level: 'info',
        kind: 'range',
        text: `The participants race ${st.minHeats} to ${st.maxHeats} heats. If the overall result adds the heats up, that favours those with more heats: count the average per heat in the race setup to keep it fair.`
      });
    else if (raced.length && st.equal)
      out.push({ level: 'info', kind: 'equal', text: `Every participant races ${st.maxHeats === 1 ? '1 heat' : st.maxHeats + ' heats'}.` });
    const small = rec.heats.map((h, i: number) => (h.places.length > 1 && h.places.length < rec.lanes ? i + 1 : 0)).filter(Boolean);
    if (small.length)
      out.push({
        level: 'info',
        kind: 'small',
        text: `${small.length === 1 ? 'Heat ' : 'Heats '}${list(small)} ${small.length === 1 ? 'has' : 'have'} fewer cars than the ${rec.lanes} lanes.`
      });
    if (st.maxHeats >= 2 && rec.lanes > 1)
      out.push({
        level: 'info',
        kind: 'lanes',
        text:
          st.laneSpread >= 2
            ? 'The lanes are not shared evenly: some participants race more often in one lane than in another. "Even out the lanes" fixes that.'
            : 'The lanes are shared evenly.'
      });
    if (st.missingPairs === 0 && rec.participants > 1)
      out.push({ level: 'info', kind: 'meet', text: 'Every participant races against every other participant at least once.' });
    return out;
  }
  // The numbers per participant for the editor: how many heats each races and in which lanes.
  function perParticipant(rec: SF.RotationRec) {
    const sched = rec.heats.filter(h => h.places.length).map(h => h.places);
    return sched.length
      ? Heats.stats(sched, rec.participants, rec.lanes).per
      : Array.from({ length: rec.participants }, () => ({ heats: 0, lanes: Array(rec.lanes).fill(0), meets: 0 }));
  }
  // (2.4.0) lane fairness: who races a lane more often than the others, and who never races a lane they could have.
  // A participant is uneven when the lanes differ by more than one heat, or when they race at least as many heats as there are lanes and miss a lane.
  // -> { uneven: [{ p, over: [lanes], none: [lanes] }], text }
  function fairness(rec: SF.RotationRec) {
    const per = perParticipant(rec),
      L = rec.lanes;
    const uneven: { p: number; over: number[]; none: number[] }[] = [];
    per.forEach((x: { heats: number; lanes: number[] }, p: number) => {
      if (!x.heats) return;
      const max = Math.max(...x.lanes),
        min = Math.min(...x.lanes),
        fair = Math.ceil(x.heats / L);
      const none = x.heats >= L ? x.lanes.map((n: number, l: number) => (n ? -1 : l)).filter((l: number) => l >= 0) : [];
      const over =
        max - min > 1 || none.length ? x.lanes.map((n: number, l: number) => (n > fair ? l : -1)).filter((l: number) => l >= 0) : [];
      if (over.length || none.length) uneven.push({ p, over, none });
    });
    const times = (n: number) => (n === 2 ? 'twice' : n + ' times');
    const list = (ls: number[]) => {
      const w = ls.map((l: number) => String(l + 1));
      return w.length > 1 ? 'lanes ' + w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w.length ? 'lane ' + w[0] : '';
    };
    const parts = uneven.slice(0, 3).map(u => {
      const x = per[u.p],
        bits = [];
      if (u.over.length) bits.push(`races ${list(u.over)} ${times(x.lanes[u.over[0]])}`);
      if (u.none.length) bits.push(`never ${list(u.none)}`);
      return `${nameOf(rec, u.p)} ${bits.join(' and ')}`;
    });
    const text = !uneven.length
      ? 'Every participant races the lanes about equally often.'
      : parts.join('; ') + (uneven.length > 3 ? `; and ${uneven.length - 3} more` : '') + '.';
    return { uneven, text };
  }
  // A colour for each participant (1.16.0), to see who stands where at a glance. It follows the number, nothing of it is saved: ten colours that are far apart (so P1 to P4 look different),
  // then the same ten lighter for P11 to P20, then darker for P21 to P30, and so on. The name or number is always on the chip as well.
  const PALETTE = ['#4c9aff', '#ff7a3d', '#3ecf8e', '#f2b705', '#a46bff', '#e5484d', '#1fb5ad', '#ff6fb5', '#9bd13e', '#b07a4a'];
  const mixHex = (hex: string, to: number, k: number) =>
    '#' +
    [1, 3, 5]
      .map(i =>
        Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k)
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
  function colorOf(p: number) {
    const n = Math.max(0, Math.floor(Number(p)) || 0),
      base = PALETTE[n % PALETTE.length],
      round = Math.floor(n / PALETTE.length) % 3;
    return round === 0 ? base : round === 1 ? mixHex(base, 255, 0.4) : mixHex(base, 0, 0.35);
  }
  const describe = (rec: SF.RotationRec) =>
    `${rec.participants} ${isTeams(rec) ? (rec.participants === 1 ? 'team' : 'teams') : 'participants'}, ${rec.lanes} ${rec.lanes === 1 ? 'lane' : 'lanes'}, ${rec.heats.filter(h => h.places.length).length} heats`;

  const api = {
    LIMITS,
    clean,
    nameOf,
    shortOf,
    blank,
    generate,
    resize,
    addParticipants,
    removeParticipant,
    place,
    swap,
    assignGroup,
    addHeat,
    addHeatFor,
    removeHeat,
    duplicateHeat,
    clearHeat,
    moveHeat,
    moveHeatTo,
    setLabel,
    setLocked,
    shuffleOrder,
    reverseOrder,
    shuffleLanes,
    evenLanes,
    setParticipantsAre,
    isTeams,
    setName,
    addGroup,
    removeGroup,
    renameGroup,
    toggleMember,
    scheduleFor,
    lanesUsed,
    signature,
    problems,
    matchDrivers,
    check,
    perParticipant,
    fairness,
    describe,
    colorOf,
    PALETTE
  };
  root.Rot = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Rot: typeof RotLib;
