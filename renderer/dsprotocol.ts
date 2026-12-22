// DS-200/DS-200b/DS-300/DS-300 RC 21-byte protocol and the DS-030's short messages, independently expressed from
// interoperability research (2.7.1: the DS-200b, DS-300 RC and DS-030 as Race Coordinator reads them).
// Synthetic replay verified; physical DS hardware qualification is still outstanding.
const DsProtocolLib = (function (root: typeof globalThis) {
  'use strict';
  const SIZE = 21;
  // the models that send 21-byte frames, and their lane codes (lane 1 first). A two-lane box may send lanes 1 and 2 as
  // the codes of lanes 1 and 2 or of lanes 8 and 7 (Race Coordinator reads both)
  const FRAME_MODELS = ['ds200', 'ds200b', 'ds300', 'ds300rc'];
  const TWO_LANE = ['ds200', 'ds200b'];
  const laneOf = (model: string, code: number) => {
    if (TWO_LANE.includes(model)) return code === 1 || code === 0x80 ? 1 : code === 2 || code === 0x40 ? 2 : 0;
    return [128, 64, 32, 16, 8, 4, 2, 1].indexOf(code) + 1;
  };
  const isBytes = (value: unknown): value is Uint8Array =>
    ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === '[object Uint8Array]';
  function checksum(bytes: ArrayLike<number>) {
    let sum = bytes[19];
    for (let i = 1; i < 18; i++) sum += bytes[i];
    return sum & 255;
  }
  function bcd(byte: number) {
    const hi = byte >>> 4,
      lo = byte & 15;
    if (hi > 9 || lo > 9) throw new Error('Invalid BCD');
    return hi * 10 + lo;
  }
  function decodeFrame(bytes: unknown, model: unknown) {
    if (!FRAME_MODELS.includes(model as string)) throw new Error('Unsupported DS timing model');
    if (!isBytes(bytes) || bytes.length !== SIZE) throw new Error('Expected 21 bytes');
    if (bytes[0] !== 0xe0 || bytes[20] !== 0xeb || bytes[2] !== SIZE) throw new Error('Invalid framing');
    if (checksum(bytes) !== bytes[18]) throw new Error('Invalid checksum');
    const base = { sequence: bytes[1], type: bytes[7], deviceByte: bytes[3] };
    // Preserve control codes rather than giving them authority over a real race.
    if (bytes[7] === 0) {
      const names = {
        161: 'start-phase-1',
        162: 'start-phase-2',
        163: 'start-phase-3',
        164: 'end',
        165: 'pause',
        166: 'end-pause',
        167: 'abort'
      };
      return { ...base, kind: 'control', code: bytes[8], action: (names as Record<number, string>)[bytes[8]] || 'unknown' };
    }
    if (bytes[7] !== 0x1b) return { ...base, kind: 'other' };
    const lane = laneOf(model as string, bytes[10]);
    if (!lane) throw new Error('Invalid lane');
    const counter = bcd(bytes[11]) * 100 + bcd(bytes[12]);
    const reaction = [0, 0xaa, 0xab, 0xaa, 0xaa].every((v, i) => bytes[13 + i] === v);
    if (reaction) return { ...base, kind: 'first-crossing-marker', lane, counter, timeTicks: null };
    const [hours, minutes, seconds, hundredths, tenThousandths] = Array.from(bytes.slice(13, 18), bcd);
    if (minutes >= 60 || seconds >= 60) throw new Error('Invalid time');
    const timeTicks = ((hours * 60 + minutes) * 60 + seconds) * 10000 + hundredths * 100 + tenThousandths;
    return { ...base, kind: 'lap', lane, counter, timeTicks };
  }
  class FrameStream {
    // (TypeScript: the fields the methods set, type-only)
    declare model: string;
    declare pending: number[];
    declare rejectedCandidates: number;
    constructor(model: string) {
      if (!FRAME_MODELS.includes(model)) throw new Error('Unsupported DS timing model');
      this.model = model;
      this.pending = [];
      this.rejectedCandidates = 0;
    }
    // a half-received frame is thrown away (a new race or heat)
    reset() {
      this.pending.length = 0;
    }
    push(chunk: unknown) {
      if (!isBytes(chunk)) throw new Error('Expected bytes');
      const events = [];
      for (const byte of chunk) {
        if (!this.pending.length && byte !== 0xe0) continue;
        this.pending.push(byte);
        // Reject an impossible length immediately. Noise is an ordinary input condition,
        // not an exception per byte (important for noisy serial streams).
        if (this.pending.length >= 3 && this.pending[2] !== SIZE) {
          this.rejectedCandidates++;
          const next = this.pending.indexOf(0xe0, 1);
          this.pending = next < 0 ? [] : this.pending.slice(next);
          continue;
        }
        if (this.pending.length < SIZE) continue;
        if (this.pending[20] !== 0xeb || checksum(this.pending) !== this.pending[18]) {
          this.rejectedCandidates++;
          const next = this.pending.indexOf(0xe0, 1);
          this.pending = next < 0 ? [] : this.pending.slice(next);
          continue;
        }
        try {
          events.push(decodeFrame(Uint8Array.from(this.pending), this.model));
        } catch {
          // A complete, checksum-valid frame with unsupported/invalid values still
          // owns its payload. Do not reinterpret an embedded E0 as a fresh packet.
          this.rejectedCandidates++;
        }
        this.pending.length = 0;
      }
      return events;
    }
  }

  // (2.7.1) the DS-030: no frames. One byte is a command (start, pause, end, abort) or a lane code (lanes 1 to 4); a lane
  // code is followed by three BCD bytes, the lap time in seconds, hundredths and ten-thousandths. 0xEE as the second time
  // byte marks a car's first crossing. The DS-030 sends no lap counter, so a missed or repeated crossing cannot be seen.
  const DS030_CONTROL: Record<number, string> = {
    0xa0: 'start-phase-1',
    0xa1: 'start-phase-2',
    0xa2: 'start-phase-3',
    0xa3: 'pause',
    0xa4: 'end',
    0xa5: 'abort'
  };
  const DS030_LANES = [0x80, 0x40, 0x20, 0x10];
  class Ds030Stream {
    declare model: string;
    declare pending: number[];
    declare lane: number;
    declare rejectedCandidates: number;
    constructor() {
      this.model = 'ds030';
      this.pending = [];
      this.lane = 0;
      this.rejectedCandidates = 0;
    }
    reset() {
      this.pending = [];
      this.lane = 0;
    }
    push(chunk: unknown) {
      if (!isBytes(chunk)) throw new Error('Expected bytes');
      const events = [];
      for (const byte of chunk) {
        if (!this.lane) {
          const lane = DS030_LANES.indexOf(byte) + 1;
          if (lane) this.lane = lane;
          else if (DS030_CONTROL[byte]) events.push({ kind: 'control', code: byte, action: DS030_CONTROL[byte] });
          else this.rejectedCandidates++;
          continue;
        }
        this.pending.push(byte);
        if (this.pending.length < 3) continue;
        const [s, h, t] = this.pending,
          lane = this.lane;
        this.pending = [];
        this.lane = 0;
        if (h === 0xee) {
          events.push({ kind: 'first-crossing-marker', lane, counter: null, timeTicks: null });
          continue;
        }
        try {
          const timeTicks = bcd(s) * 10000 + bcd(h) * 100 + bcd(t);
          events.push({ kind: 'lap', lane, counter: null, timeTicks });
        } catch {
          this.rejectedCandidates++;
        }
      }
      return events;
    }
  }
  // the reader for a model: the DS-030's messages or the 21-byte frames
  const streamFor = (model: string) => (model === 'ds030' ? new Ds030Stream() : new FrameStream(model));

  const api = { checksum, decodeFrame, FrameStream, Ds030Stream, streamFor, FRAME_MODELS };
  root.DsProtocol = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DsProtocol: typeof DsProtocolLib;
