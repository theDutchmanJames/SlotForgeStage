// Plays the announcements of an audio set: a line with a sound file plays the file, a line with text is spoken by a Windows voice.
// Calls wait in a queue so they do not talk over each other; how soon a call is said is its rank (AudioCalls.rank).
const SoundLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const A = typeof module !== 'undefined' ? require!('./announcer.js') : root.Announcer;
  const MAX_FILE = 10000000; // bytes of a sound file (10 MB: about ten minutes of MP3). Sound files are saved inside the database, so there has to be some limit (it was 1.5 MB before 1.1.0)
  const { rank, CLEARS, REPLACES, OLD_LINES, LIKE } = A.catalogue;
  const num = (v: string | number | null | undefined, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, n)) : d;
  };

  // a new set starts with the calls of a club night on, and the ready-made sentences
  function defaultSet(name?: string) {
    const calls: Record<string, SF.AudioCall> = {};
    A.CALLS.forEach((c: (typeof Announcer.CALLS)[number]) => {
      calls[c.id] = { on: c.defaultOn !== false, lines: (c.lines || []).map((text: string) => ({ text, file: '' })) };
    });
    return {
      name: name || 'New audio set',
      voice: '',
      rate: 1,
      pitch: 1,
      volume: 1,
      driverBy: 'name',
      ambVolume: 0.8,
      ambDuck: true,
      ambDuckLevel: 35,
      ambMax: 6,
      ...A.catalogue.cleanSettings({}),
      callsVersion: 2,
      calls
    };
  }
  const plain = (l: SF.AudioLine) => !l.file && !hasOnly(l.only) && (!l.mode || l.mode === 'text');
  // A set saved before the new calls (0.10.1): ready-made sentences become the new ones, a call stays on or off as it was, and a new call is on when
  // the call it belongs to is. A call with a sentence or recording of the user's own keeps all its sentences.
  function upgrade(calls: Record<string, SF.AudioCall>, saved: Record<string, SF.AudioCall>) {
    A.CALLS.forEach((c: (typeof Announcer.CALLS)[number]) => {
      const had = saved[c.id];
      if (had) {
        const lines = (had.lines || []).filter(Boolean);
        if (lines.length && lines.every(l => plain(l) && (OLD_LINES[c.id] || []).includes(l.text)))
          calls[c.id] = { ...had, lines: (c.lines || []).map((text: string) => ({ text, file: '' })) };
      } else {
        const like = saved[LIKE[c.id]];
        if (like && like.on === false) calls[c.id] = { ...calls[c.id], on: false };
      }
    });
  }
  // a saved set with what is missing filled in
  function normalize(saved: any) {
    // any: an audio set as stored (a record of the file or an import: copied, and filled in here)
    const d = defaultSet(saved && saved.name),
      copy = JSON.parse(JSON.stringify(saved || {}));
    Object.assign(d, copy);
    d.calls = { ...defaultSet().calls, ...(copy.calls || {}) };
    if (copy.calls && !(copy.callsVersion >= 2)) upgrade(d.calls, copy.calls);
    d.callsVersion = 2;
    delete d.id;
    return d;
  }
  // the presets: Essential says who comes, who won and what stops the race; Club is a new set; Broadcast everything (and does not repeat itself
  // about one racer)
  const ESSENTIAL = [
    'dragcall',
    'dragredlight',
    'dragholeshot',
    'dragmov',
    'dragfoulwin',
    'dragdirector',
    'dragout',
    'dragchanged',
    'dragundo',
    'dragbye',
    'dragnowin',
    'dragrerun',
    'dragresume',
    'dragback',
    'dragking',
    'dragfinal'
  ];
  function profile(set: unknown, name: string) {
    const d = normalize(set);
    A.CALLS.forEach((c: (typeof Announcer.CALLS)[number]) => {
      const cc = d.calls[c.id];
      cc.on = rank(c.id) === 1 || (name === 'Essential' ? ESSENTIAL.includes(c.id) : name === 'Broadcast' || c.defaultOn !== false);
      if (rank(c.id) > 2 && name === 'Broadcast' && !(cc.cooldown > 0)) {
        cc.cooldown = 20;
        cc.coolFor = 'driver';
      }
    });
    return d;
  }
  const diagnostics: { call: string; why: string }[] = [];
  const note = (call: string, why: string) => {
    diagnostics.push({ call, why });
    if (diagnostics.length > 80) diagnostics.shift();
  };
  // A sentence can have a condition (line.only: { driver: id }): it is said only when the call is about that racer. facts: what the race knows about the
  // call: { driverId }. (The conditions of the lap app, top, time and gap, are never met: such a sentence is not said.)
  const hasOnly = (o: any) => !!o && ((typeof o.driver === 'string' && o.driver !== '') || o.top > 0 || o.time > 0 || o.gap > 0); // any: the conditions of a stored sentence
  function passes(only: any, facts: any) {
    // any: the conditions of a stored sentence; any: the facts of the call, or nothing
    if (!hasOnly(only)) return true;
    if (only.top > 0 || only.time > 0 || only.gap > 0) return false;
    return (facts || {}).driverId === only.driver;
  }
  // what to play for a call: the chosen line (random among those that have something), with its words filled in. null = say nothing
  // A sentence with conditions that hold is chosen before the sentences without conditions; when no sentence has conditions that hold, one without conditions is chosen.
  function choose(
    set: SF.AudioSet | null | undefined,
    callId: string,
    vars: SF.SoundVars | null | undefined,
    rnd: (() => number) | null | undefined,
    facts: SF.SoundFacts | null | undefined
  ) {
    const def = A.CALLS.find((x: (typeof Announcer.CALLS)[number]) => x.id === callId); // a call the set does not know yet (added in a later version) uses its ready-made sentences
    const c =
      set &&
      set.calls &&
      (set.calls[callId] || (def && { on: def.defaultOn !== false, lines: def.lines.map((text: string) => ({ text, file: '' })) }));
    if (!c || c.on === false) return null;
    const lines = (c.lines || []).filter((l: SF.AudioLine) => {
      if (!l) return false;
      const file = String(l.file || '').startsWith('data:'),
        text = !!String(l.text || '').trim();
      return l.mode === 'file' ? file : l.mode === 'both' ? file && text : l.mode === 'text' ? text : file || text;
    });
    if (!lines.length) return null;
    const fit = lines.filter(
        (l: SF.AudioLine) =>
          passes(l.only, facts) &&
          ((l.file && l.mode !== 'both' && l.mode !== 'text') ||
            !def ||
            (() => {
              const check = A.catalogue.inspect(l.text, def, vars);
              return !check.unknown.length && !check.missing.length;
            })())
      ),
      special = fit.filter((l: SF.AudioLine) => hasOnly(l.only)),
      pool = special.length ? special : fit;
    if (!pool.length) {
      // (nothing fits, and the sentences are all ready-made: the shorter ready-made ones, that need less)
      const stock = def && def.spare && lines.every((l: SF.AudioLine) => plain(l) && def.lines.includes(l.text));
      const text = stock && def.spare!.find((x: string) => !A.catalogue.inspect(x, def, vars).missing.length);
      return text ? { text: A.fill(text, vars) } : null;
    }
    const l = pool[Math.min(pool.length - 1, Math.floor((rnd || Math.random)() * pool.length))];
    return l.file && String(l.file).startsWith('data:') && l.mode !== 'text'
      ? { file: l.file, ...(l.mode === 'both' ? { text: A.fill(l.text, vars) } : {}) }
      : { text: A.fill(l.text, vars) };
  }

  // a number from lo to hi; a set that does not have the setting yet (or text that is no number) uses `fallback`
  const bounded = (v: string | number | null | undefined, fallback: number, lo: number, hi: number) => {
    const n = Number(v);
    return v !== undefined && v !== null && v !== '' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const S: SF.SoundState = {
    queue: [],
    busy: false,
    gen: 0,
    backend: null,
    log: [],
    cool: new Map(),
    now: () => Date.now(),
    ambBackend: null,
    amb: { items: [], pending: [], duck: false, log: [] },
    later: (fn: () => void, ms: number) => setTimeout(fn, ms),
    unlater: (t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>)
  }; // (gen: counts the times everything was stopped; a call that was cut off must not release the one that came after it)
  // (2.4.0) the speaker the set plays on (sound files, recorded names and ambient sounds; the voice itself plays on the speaker Windows uses)
  let sinkId = '';
  const toSink = (a: HTMLAudioElement) => {
    if (sinkId && a && typeof a.setSinkId === 'function') a.setSinkId(sinkId).catch(() => {});
  };
  const sink = (id: unknown) => {
    sinkId = typeof id === 'string' ? id : '';
  };
  // (2.4.0) a sentence with a recorded driver name (the announcer marks it ⟦driverId⟧): the words, the recording, the words
  const MARK = /⟦([^⟧]+)⟧/g;
  function piecesOf(text: string | null | undefined, names: SF.AudioSet['names']) {
    const s = String(text || ''),
      out = [];
    let last = 0;
    s.replace(MARK, (m, id, at) => {
      if (at > last) out.push({ text: s.slice(last, at) });
      const n = (names && names[id]) || {};
      out.push(n.file ? { file: n.file } : { text: n.say || n.name || '' });
      last = at + m.length;
      return m;
    });
    if (last < s.length) out.push({ text: s.slice(last) });
    return out.filter((p: SF.SoundWhat) => p.file || String(p.text).trim());
  }
  // the browser's own voices and sound player (replaced in tests)
  function browser() {
    let cur: any = null; // any: what is playing now (an utterance or an Audio of the page, with its done and its timer): held here, so that the browser does not collect it before it has ended, and so that it can be ended
    const end = (c: any) => {
      // any: what plays now (see cur)
      if (cur === c) cur = null;
      clearTimeout(c.t);
      c.done();
    };
    return {
      voices: () => (root.speechSynthesis ? root.speechSynthesis.getVoices() : []),
      speak(text: string | undefined, o: SF.SoundVoice, done: () => void) {
        if (!root.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return done();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = o.rate;
        u.pitch = o.pitch;
        u.volume = o.volume;
        const v = o.voice && root.speechSynthesis.getVoices().find((x: SpeechSynthesisVoice) => x.name === o.voice);
        if (v) {
          u.voice = v;
          u.lang = v.lang;
        }
        const c = { u, done, t: setTimeout(() => end(c), Math.max(5000, (String(text).length * 200) / (o.rate || 1))) }; // (a voice that never says it has finished does not hold up the calls that follow)
        cur = c;
        u.onend = u.onerror = () => end(c);
        root.speechSynthesis.speak(u);
      },
      file(url: string, o: SF.SoundVoice, done: () => void) {
        try {
          const a = new root.Audio(url);
          a.volume = o.volume;
          toSink(a);
          const c = { a, done, t: null };
          cur = c;
          a.onended = a.onerror = () => end(c);
          const p = a.play();
          if (p && p.catch) p.catch(() => end(c));
        } catch (e) {
          done();
        }
      },
      stop() {
        if (root.speechSynthesis) root.speechSynthesis.cancel();
        const c = cur;
        if (c && c.a) {
          try {
            c.a.onended = c.a.onerror = null;
            c.a.pause();
          } catch (e) {
            /* it is gone */
          }
          end(c);
        } // (a recorded file stops too, not only the voice)
      }
    };
  }
  const be = (): SF.SoundBackend => S.backend || (S.backend = browser());
  function next() {
    if (S.busy) return;
    const it = S.queue.shift();
    if (!it) return;
    if (it.expiry && S.now() > it.expiry) {
      note(it.callId, 'Expired while waiting');
      if (it.after) it.after();
      return next();
    }
    S.busy = true;
    S.cur = it;
    ambDuck(true);
    let over = false;
    const gen = S.gen; // (while a call is said, the ambient sounds are lowered, when the set says so)
    const done = () => {
      if (over) return;
      over = true;
      const mine = gen === S.gen;
      if (mine) S.busy = false;
      if (typeof it.after === 'function') {
        try {
          it.after();
        } catch (e) {
          /* what follows a call never breaks the sound */
        }
      }
      if (mine) {
        next();
        if (!S.busy) ambDuck(false);
      }
    }; // (a call that was cut off by an urgent one or by Stop ends without starting the next, which is already going)
    const o = {
      rate: num(it.set.rate, 1, 0.5, 2),
      pitch: num(it.set.pitch, 1, 0, 2),
      volume: num(it.set.volume, 1, 0, 1),
      voice: it.set.voice || ''
    };
    if (it.set.sink !== undefined) sink(it.set.sink);
    // the words, with a recorded name played where the announcer marked it
    const speakText = (text: string | undefined, then: () => void) => {
      if (!MARK.test(String(text || ''))) return be().speak(text, o, then);
      MARK.lastIndex = 0;
      const parts = piecesOf(text, it.set.names);
      const go = (i: number) => {
        if (i >= parts.length || gen !== S.gen) return then();
        const p: SF.SoundWhat = parts[i];
        if (p.file) be().file(p.file, o, () => go(i + 1));
        else be().speak(p.text, o, () => go(i + 1));
      };
      go(0);
    };
    S.log.push(it.what.file ? 'file' : String(it.what.text || '').replace(MARK, ''));
    if (S.log.length > 200) S.log.splice(0, S.log.length - 200);
    if (it.what.file)
      be().file(it.what.file, o, () => {
        if (it.what.text && gen === S.gen) speakText(it.what.text, done);
        else done();
      });
    else speakText(it.what.text, done);
  }
  // "not again within N seconds": a call of the set (call.cooldown, call.coolFor 'driver' = counted for each driver) that was said lately is not said again; a call that is held back does not start a new wait
  function cooling(set: SF.AudioSet, callId: string, vars: SF.SoundVars | null | undefined, facts: SF.SoundFacts | null | undefined) {
    const c = set && set.calls && set.calls[callId],
      secs = num(c && c.cooldown, 0, 0, 3600);
    if (!(secs > 0)) return false;
    const who = c!.coolFor === 'driver' ? '|' + ((facts && facts.driverId) || (vars && vars.driver) || '') : '',
      key = (set.id || set.name || '') + '|' + callId + who,
      t = S.now();
    if (S.cool.has(key) && t - S.cool.get(key)! < secs * 1000) return true;
    S.cool.set(key, t);
    return false;
  }
  // ---- Ambient Race Sounds (1.48.0) ----
  // Sound files the user brings, played on a channel of their own: they do not wait in the queue of the spoken calls, are not cut off by an urgent call, and any number (up to the limit of the set) can play
  // at the same time as each other and as the voice. A sound starts when an event of the race happens (Announcer.AMBIENT says which: on) and can be cut short by another (stop).
  // set: ambVolume (0 to 1), ambDuck (lower them while a call is said), ambDuckLevel (percent they are lowered to), ambMax (most sounds at once); call: vol (percent), delay (seconds), cut.
  // A sound with loop: true (1.50.0) plays again and again from its start moment until its stop moment; it fades in and out (call.fadeIn 2 and call.fadeOut 3 seconds when not set), is only started once and is not counted in ambMax.
  const ambOf = (set: SF.AudioSet | null | undefined) => ({
    volume: num(set && set.ambVolume, 0.8, 0, 1),
    duck: !(set && set.ambDuck === false),
    level: num(set && set.ambDuckLevel, 35, 0, 100) / 100,
    max: Math.round(num(set && set.ambMax, 6, 1, 16))
  });
  const ambVol = (set: SF.AudioSet | null | undefined, call: SF.AudioCall | null | undefined, ducked: boolean) => {
    const o = ambOf(set);
    return Math.max(0, Math.min(1, ((o.volume * num(call && call.vol, 100, 0, 100)) / 100) * (ducked && o.duck ? o.level : 1)));
  };
  // the browser's own player (replaced in tests): play(url, volume, ended, { loop }) returns { stop(), volume(v) }
  function ambientBrowser() {
    return {
      play(url: string, vol: number, ended: () => void, o: { loop?: boolean }) {
        try {
          const a = new root.Audio(url);
          a.volume = vol;
          toSink(a);
          a.loop = !!(o && o.loop);
          a.onended = a.onerror = ended;
          const p = a.play();
          if (p && p.catch) p.catch(() => ended());
          return {
            stop() {
              try {
                a.onended = a.onerror = null;
                a.pause();
              } catch (e) {
                /* it is gone */
              }
            },
            volume(v: number) {
              try {
                a.volume = v;
              } catch (e) {
                /* it is gone */
              }
            }
          };
        } catch (e) {
          ended();
          return null;
        }
      }
    };
  }
  const abe = () => S.ambBackend || (S.ambBackend = ambientBrowser());
  const ambEnd = (it: SF.AmbientItem) => {
    const i = S.amb.items.indexOf(it);
    if (i >= 0) S.amb.items.splice(i, 1);
    if (it.fadeTimer !== null && it.fadeTimer !== undefined) {
      S.unlater(it.fadeTimer);
      it.fadeTimer = null;
    }
  };
  const ambHalt = (it: SF.AmbientItem) => {
    ambEnd(it);
    try {
      if (it.h) it.h.stop();
    } catch (e) {
      /* it is gone */
    }
  };
  // lower the sounds that play (and the ones that start while it lasts) while a call is said, back up when it is over
  // the volume of a sound that plays: the volume of the set and of the sound, lowered while a call is said, and the fade of a loop
  const ambApply = (it: SF.AmbientItem) => {
    try {
      if (it.h) it.h.volume(ambVol(it.set, it.call, S.amb.duck) * it.fade);
    } catch (e) {
      /* it is gone */
    }
  };
  function ambDuck(on: boolean) {
    if (S.amb.duck === on) return;
    S.amb.duck = on;
    S.amb.items.forEach(ambApply);
  }
  // fade a sound (a loop) to a volume factor (1 = full, 0 = silent) in some seconds, in steps of a tenth of a second; done: called when it has got there
  function ambFade(it: SF.AmbientItem, to: number, secs: number, done?: () => void) {
    if (it.fadeTimer !== null && it.fadeTimer !== undefined) {
      S.unlater(it.fadeTimer);
      it.fadeTimer = null;
    }
    const from = it.fade,
      steps = Math.round(secs * 10);
    let n = 0;
    if (!(steps >= 1)) {
      it.fade = to;
      ambApply(it);
      if (done) done();
      return;
    }
    const tick = () => {
      n++;
      it.fade = from + (to - from) * Math.min(1, n / steps);
      ambApply(it);
      if (n >= steps) {
        it.fadeTimer = null;
        if (done) done();
      } else it.fadeTimer = S.later(tick, 100);
    };
    it.fadeTimer = S.later(tick, 100);
  }
  function ambStart(set: SF.AudioSet, id: string, call: SF.AudioCall, file: string, loop?: boolean) {
    const max = ambOf(set).max,
      items = S.amb.items,
      fin = num(call && call.fadeIn, 2, 0, 30);
    if (!loop)
      for (
        let plain = items.filter((i: SF.AmbientItem) => !i.loop);
        plain.length >= max;
        plain = items.filter((i: SF.AmbientItem) => !i.loop)
      )
        ambHalt(plain[0]); // (the oldest makes room: a new sound matters more than one that has played a while; the loops are not counted)
    const it: SF.AmbientItem = { id, set, call, h: null, loop: !!loop, fade: loop && fin > 0 ? 0 : 1, out: false, fadeTimer: null };
    items.push(it);
    S.amb.log.push({ id, file: file.slice(0, 40), volume: ambVol(set, call, S.amb.duck) * it.fade, loop: !!loop });
    if (S.amb.log.length > 200) S.amb.log.splice(0, S.amb.log.length - 200);
    try {
      it.h = abe().play(file, ambVol(set, call, S.amb.duck) * it.fade, () => ambEnd(it), { loop: !!loop });
    } catch (e) {
      ambEnd(it);
    } // (a player that cannot play leaves nothing behind that would take the place of another sound)
    if (loop && fin > 0 && items.includes(it)) ambFade(it, 1, fin);
    return it;
  }
  // a loop that is playing fades out first, and is gone when it has; one that has not started (its delay is waiting) is dropped
  function ambCut(id: string) {
    S.amb.pending = S.amb.pending.filter((p: SF.AmbientPending) => {
      if (p.id !== id) return true;
      S.unlater(p.timer);
      return false;
    });
    S.amb.items
      .filter((it: SF.AmbientItem) => it.id === id && !it.out)
      .forEach((it: SF.AmbientItem) => {
        it.out = true;
        ambFade(it, 0, num(it.call && it.call.fadeOut, 3, 0, 30), () => ambHalt(it));
      });
  }
  // one ambient sound (def of Announcer.AMBIENT) for an event: null when it is off, has no file, or is cooling down
  function ambPlay(set: SF.AudioSet, def: (typeof Announcer.AMBIENT)[number], rnd: (() => number) | null | undefined) {
    const c = set.calls && set.calls[def.id];
    if (!c || c.on === false) return null;
    const what: SF.SoundWhat | null = choose(set, def.id, null, rnd, null);
    if (!what || !what.file) return null;
    if (cooling(set, def.id, null, null)) return null;
    const delay = num(c.delay, 0, 0, 30);
    if (def.loop) {
      // a loop plays once at a time: one that is playing goes on (one that was fading out comes back), one that is waiting for its delay is not started twice
      const on = S.amb.items.find((i: SF.AmbientItem) => i.id === def.id);
      if (on) {
        if (on.out) {
          on.out = false;
          ambFade(on, 1, num(c.fadeIn, 2, 0, 30));
        }
        return null;
      }
      if (S.amb.pending.some((p: SF.AmbientPending) => p.id === def.id)) return null;
    }
    if (delay > 0) {
      const p: SF.AmbientPending = { id: def.id, timer: null };
      p.timer = S.later(() => {
        S.amb.pending = S.amb.pending.filter((x: SF.AmbientPending) => x !== p);
        try {
          ambStart(set, def.id, c, what.file!, def.loop);
        } catch (e) {
          /* a sound problem never stops the race */
        }
      }, delay * 1000);
      S.amb.pending.push(p);
    } else ambStart(set, def.id, c, what.file, def.loop);
    return { id: def.id, file: what.file };
  }
  // an event of the race (a moment of dragcalls.ts, or a call about to be said): the ambient sounds that end because of it, then the ones that start because of it
  function ambientFor(set: SF.AudioSet | null | undefined, event: string, rnd?: (() => number) | null) {
    if (!set || !set.calls) return [];
    A.AMBIENT.forEach((def: (typeof Announcer.AMBIENT)[number]) => {
      if ((def.stop || []).includes(event)) ambCut(def.id);
    });
    return A.AMBIENT.filter((def: (typeof Announcer.AMBIENT)[number]) => def.on.includes(event))
      .map((def: (typeof Announcer.AMBIENT)[number]) => ambPlay(set, def, rnd))
      .filter(Boolean);
  }
  function ambStopAll() {
    S.amb.pending.forEach((p: SF.AmbientPending) => S.unlater(p.timer));
    S.amb.pending = [];
    S.amb.items.slice().forEach(ambHalt);
    S.amb.duck = false;
  }
  // a sound of the set played at once (the Test button of the audio editor): with the volume of the set and of the call
  function ambientTest(set: SF.AudioSet, id: string, file: string) {
    if (!file || !String(file).startsWith('data:')) return false;
    try {
      ambStart(set, id, (set.calls && set.calls[id]) || {}, file);
      return true;
    } catch (e) {
      return false;
    }
  }
  // a new race: nothing was said lately
  const resetCool = () => {
    S.cool = new Map();
  };
  // say a call now (or as soon as the earlier ones are done); returns what was played, or null. after: called once when it has been said (or could not be played)
  function say(
    set: SF.AudioSet,
    callId: string,
    vars: SF.SoundVars | null | undefined,
    rnd?: (() => number) | null,
    after?: () => void,
    facts?: SF.SoundFacts | null
  ) {
    try {
      ambientFor(set, callId, rnd);
    } catch (e) {
      /* a sound problem never stops the race, or the voice */
    } // (the ambient sounds of this event: on their own channel, whether or not the call is said)
    const what = choose(set, callId, vars, rnd, facts);
    if (!what) {
      note(callId, 'Disabled, empty, or no message matches the facts and available values');
      return null;
    }
    if (cooling(set, callId, vars, facts)) {
      note(callId, 'Minimum repeat interval');
      return null;
    }
    const n = rank(callId),
      important = n <= 2,
      clears = CLEARS.includes(callId),
      gone = REPLACES[callId] || [];
    S.queue = S.queue.filter((x: SF.SoundQueueItem) => {
      if (!clears && !gone.includes(x.callId)) return true;
      note(x.callId, 'Replaced by newer commentary');
      return false;
    });
    if (n === 1 && (clears || (S.busy && S.cur && rank(S.cur.callId) > 2))) {
      S.gen++;
      if (be().stop) be().stop!();
      S.busy = false;
    } else if (n > 1 && S.queue.length > 3) {
      // busy: the oldest extra makes way, then the oldest news; an extra never pushes out news
      let old = S.queue.findIndex((x: SF.SoundQueueItem) => rank(x.callId) === 4);
      if (old < 0 && n < 4) old = S.queue.findIndex((x: SF.SoundQueueItem) => !x.important);
      if (old >= 0) {
        note(S.queue[old].callId, 'Replaced by newer commentary');
        S.queue.splice(old, 1);
      } else if (n === 4) {
        note(callId, 'Too busy for an extra call');
        return null;
      }
    }
    const age = num(set.queueAge, 12, 0, 120);
    const item = { set, what, after, callId, important, expiry: age && !important ? S.now() + age * 1000 : 0 };
    const first = S.queue.findIndex((x: SF.SoundQueueItem) => rank(x.callId) > n);
    if (first >= 0) S.queue.splice(first, 0, item);
    else S.queue.push(item);
    next();
    return what;
  }
  // what is being said and what waits ends; the ambient sounds go on, at their own volume again (the call that was cut off no longer raises them itself)
  function stopVoice() {
    S.queue = [];
    S.busy = false;
    S.gen++;
    if (S.backend && S.backend.stop) S.backend.stop();
    else if (root.speechSynthesis) root.speechSynthesis.cancel();
    ambDuck(false);
  }
  function stop() {
    ambStopAll();
    stopVoice();
  }
  const voices = () => {
    try {
      return be().voices ? be().voices!() : [];
    } catch (e) {
      return [];
    }
  };
  // The browser fills its list of voices only after somebody asked for it: asked here, at the start, so the first call has the voice of the set.
  try {
    if (root.speechSynthesis) root.speechSynthesis.getVoices();
  } catch (e) {
    /* no voices: the default one speaks */
  }

  // The voice report (1.16.1): the voices the app is offered by the browser inside it, and what Windows lists (voicereport.js: host = { windows, os, parts: [{ title, lines }] }), as text
  // that can be copied and sent. o: { ua (the browser's name), voices: [{ name, lang, localService }], host }
  function reportText(o: SF.VoiceReportInput | null | undefined) {
    o = o || {};
    const ua = String(o.ua || ''),
      pick = (re: RegExp, label: string) => {
        const m = re.exec(ua);
        return m ? `${label} ${m[1]}` : '';
      },
      voices = o.voices || [],
      host = o.host || null;
    const lines = [
      'SlotForge Stage: voice report',
      [pick(/Electron\/([\d.]+)/, 'Electron'), pick(/Chrome\/([\d.]+)/, 'Chromium')].filter(Boolean).join(', ') +
        (host && host.os ? ` on ${host.os}` : ''),
      '',
      `Voices the app is offered (${voices.length}):`,
      ...(voices.length
        ? voices.map(
            (v: { name: string; lang?: string; localService?: boolean }) =>
              `  ${v.name} | ${v.lang || '?'} | ${v.localService === false ? 'online' : 'on this computer'}`
          )
        : ['  (none)'])
    ];
    if (!host) lines.push('', 'The voice lists of Windows could not be asked.');
    else if (!host.windows) lines.push('', 'This computer is not running Windows, so there are no Windows voice lists to show.');
    else
      (host.parts || []).forEach((p: { title: string; lines?: string[] }) =>
        lines.push('', `${p.title}:`, ...(p.lines || []).map((l: string) => `  ${l}`))
      );
    return lines.join('\n');
  }

  const api = {
    rank,
    sink,
    MAX_FILE,
    reportText,
    bounded,
    defaultSet,
    normalize,
    profile,
    diagnostics,
    choose,
    passes,
    hasOnly,
    say,
    resetCool,
    stop,
    stopVoice,
    voices,
    ambientOf: ambOf,
    ambientFor,
    ambientTest,
    state: S
  };
  root.Sound = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Sound: typeof SoundLib;
