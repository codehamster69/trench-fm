"use client";
// Generative lofi/synthwave engine driven by market data. Browser-only: Tone is imported dynamically in start().
import type * as ToneT from "tone";
import type { Mood, PoolSnapshot } from "@/lib/types";

export interface NoteEvent {
  poolAddress: string;
  side: "buy" | "sell";
  velocity: number;
}

interface Pending {
  at: number; // ms epoch
  pool: PoolSnapshot;
  side: "buy" | "sell";
  velocity: number;
}

interface Rec {
  mr: MediaRecorder;
  chunks: Blob[];
  startedAt: number;
}

const WINDOW_MS = 30_000;
const MAX_NOTES_PER_SEC = 4;

const MAJOR = [0, 2, 4, 7, 9]; // C major pentatonic
const MINOR = [0, 3, 5, 7, 10]; // A minor pentatonic
const CHORDS = {
  major: [
    { pad: [60, 64, 67, 71], bass: 36 },
    { pad: [57, 60, 64, 67], bass: 33 },
    { pad: [53, 57, 60, 64], bass: 29 },
    { pad: [55, 59, 62, 65], bass: 31 },
  ],
  minor: [
    { pad: [57, 60, 64, 67], bass: 33 },
    { pad: [53, 57, 60, 64], bass: 29 },
    { pad: [60, 64, 67, 71], bass: 36 },
    { pad: [55, 59, 62, 65], bass: 31 },
  ],
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function scaleMidis(kind: "major" | "minor", lo: number, hi: number): number[] {
  const root = kind === "major" ? 0 : 9; // pitch class of C or A
  const iv = kind === "major" ? MAJOR : MINOR;
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (iv.includes((((m - root) % 12) + 12) % 12)) out.push(m);
  return out;
}

export class MusicEngine {
  private T!: typeof ToneT;
  private started = false;
  private running = false;
  private mood: Mood = { bpm: 92, scale: "minor", energy: 0.4, buyRatio: 0.5, label: "Warming up" };
  private queue: Pending[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private noteCbs: ((e: NoteEvent) => void)[] = [];
  private step = 0;
  private bar = 0;

  private musicGain!: ToneT.Gain;
  private lpf!: ToneT.Filter;
  private limiter!: ToneT.Limiter;
  private kick!: ToneT.MembraneSynth;
  private hat!: ToneT.NoiseSynth;
  private snare!: ToneT.NoiseSynth;
  private pad!: ToneT.PolySynth;
  private bass!: ToneT.MonoSynth;
  private pluck!: ToneT.PolySynth;
  private thud!: ToneT.PolySynth;
  private sting!: ToneT.PolySynth;
  private recs: Rec[] = [];
  private recDest: MediaStreamAudioDestinationNode | null = null;
  private recTimer: ReturnType<typeof setInterval> | null = null;

  onNote(cb: (e: NoteEvent) => void): () => void {
    this.noteCbs.push(cb);
    return () => {
      this.noteCbs = this.noteCbs.filter((c) => c !== cb);
    };
  }

  private analyser: ToneT.Analyser | null = null;

  /** FFT analyser (64 bins) tapped from the master limiter, for the visualizer. Null until audio has started. */
  getAnalyser(): ToneT.Analyser | null {
    if (!this.started || !this.T) return null;
    if (!this.analyser) {
      this.analyser = new this.T.Analyser("fft", 64);
      this.analyser.smoothing = 0.7;
      this.limiter.connect(this.analyser);
    }
    return this.analyser;
  }

  get isRunning() {
    return this.running;
  }

  async start(): Promise<void> {
    if (!this.T) this.T = await import("tone");
    const T = this.T;
    await T.start();
    if (!this.started) {
      this.build();
      this.started = true;
    }
    T.getTransport().start();
    this.running = true;
    this.timer ??= setInterval(() => this.pump(), 90);
    this.startRecorders();
  }

  stop(): void {
    if (!this.started) return;
    this.T.getTransport().pause();
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stopRecorders();
  }

  private build() {
    const T = this.T;
    this.limiter = new T.Limiter(-3).toDestination();
    this.musicGain = new T.Gain(1).connect(this.limiter);
    this.lpf = new T.Filter(1800, "lowpass", -12).connect(this.musicGain);
    const delay = new T.FeedbackDelay("8n.", 0.3).connect(this.musicGain);
    delay.wet.value = 0.3;

    this.kick = new T.MembraneSynth({ pitchDecay: 0.04, octaves: 5, envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.1 } }).connect(this.musicGain);
    this.kick.volume.value = -8;
    const hatF = new T.Filter(7000, "highpass").connect(this.musicGain);
    this.hat = new T.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } }).connect(hatF);
    this.hat.volume.value = -26;
    const snF = new T.Filter(1800, "bandpass").connect(this.musicGain);
    this.snare = new T.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.001, decay: 0.16, sustain: 0 } }).connect(snF);
    this.snare.volume.value = -18;
    this.pad = new T.PolySynth(T.Synth, { oscillator: { type: "sawtooth" }, envelope: { attack: 0.8, decay: 0.4, sustain: 0.7, release: 1.5 } }).connect(this.lpf);
    this.pad.volume.value = -24;
    this.bass = new T.MonoSynth({ oscillator: { type: "square" }, filter: { Q: 2, type: "lowpass", rolloff: -24 }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.4, release: 0.2 }, filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.2, baseFrequency: 120, octaves: 2 } }).connect(this.musicGain);
    this.bass.volume.value = -14;
    this.pluck = new T.PolySynth(T.Synth, { oscillator: { type: "triangle" }, envelope: { attack: 0.003, decay: 0.25, sustain: 0, release: 0.4 } }).connect(delay);
    this.pluck.volume.value = -14;
    const thudF = new T.Filter(500, "lowpass").connect(this.musicGain);
    this.thud = new T.PolySynth(T.Synth, { oscillator: { type: "sine" }, envelope: { attack: 0.005, decay: 0.3, sustain: 0, release: 0.3 } }).connect(thudF);
    this.thud.volume.value = -10;
    this.sting = new T.PolySynth(T.Synth, { oscillator: { type: "square" }, envelope: { attack: 0.005, decay: 0.12, sustain: 0.1, release: 0.2 } }).connect(this.limiter);
    this.sting.volume.value = -16;

    const tr = T.getTransport();
    tr.bpm.value = this.mood.bpm;
    tr.scheduleRepeat((time) => this.tick(time), "16n");
    this.applyMood(0);

    try {
      const raw = T.getContext() as unknown as { createMediaStreamDestination?: () => MediaStreamAudioDestinationNode };
      this.recDest = raw.createMediaStreamDestination?.() ?? null;
      if (this.recDest) this.limiter.connect(this.recDest as unknown as ToneT.InputNode);
    } catch {
      this.recDest = null;
    }
  }

  private tick(time: number) {
    const T = this.T;
    const s = this.step;
    const e = this.mood.energy;
    const chord = CHORDS[this.mood.scale][this.bar % 4];
    if (s === 0) {
      this.pad.triggerAttackRelease(chord.pad.map((m) => T.Frequency(m, "midi").toFrequency()), "1m", time);
    }
    if (s === 0 || s === 8 || (s === 10 && Math.random() < 0.5) || (s === 14 && e > 0.6 && Math.random() < 0.4)) {
      this.kick.triggerAttackRelease("C1", "8n", time, s === 0 ? 1 : 0.8);
    }
    if (s === 4 || s === 12) this.snare.triggerAttackRelease("16n", time, 0.6);
    const hatOn = s % 4 === 2 || (s % 2 === 0 && Math.random() < 0.3 + e * 0.6) || (s % 2 === 1 && Math.random() < e * 0.5);
    if (hatOn) this.hat.triggerAttackRelease("32n", time, 0.3 + Math.random() * 0.4);
    if ([0, 3, 6, 8, 11, 14].includes(s) && !(s !== 0 && Math.random() < 0.15)) {
      this.bass.triggerAttackRelease(T.Frequency(chord.bass, "midi").toFrequency(), "8n", time, 0.8);
    }
    this.step = (s + 1) % 16;
    if (this.step === 0) {
      this.bar++;
    }
  }

  private applyMood(ramp = 6) {
    if (!this.started) return;
    const m = this.mood;
    this.T.getTransport().bpm.rampTo(m.bpm, ramp);
    this.lpf.frequency.rampTo(500 + m.energy * 5500, ramp);
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.applyMood();
  }

  setPools(pools: PoolSnapshot[]) {
    // Spread m5 buys/sells over the next 30s with Poisson-ish (uniform random) timing.
    const items: { pool: PoolSnapshot; side: "buy" | "sell"; n: number; avg: number }[] = [];
    let total = 0;
    for (const p of pools) {
      const buys = p.m5?.buys ?? 0;
      const sells = p.m5?.sells ?? 0;
      const count = buys + sells;
      const avg = count > 0 ? (p.m5?.volumeUsd ?? 0) / count : 0;
      if (buys > 0) items.push({ pool: p, side: "buy", n: buys, avg });
      if (sells > 0) items.push({ pool: p, side: "sell", n: sells, avg });
      total += count;
    }
    const maxEvents = MAX_NOTES_PER_SEC * (WINDOW_MS / 1000);
    const target = Math.min(maxEvents, Math.max(20, total / 10));
    const k = total > 0 ? Math.min(1, target / total) : 0;
    const now = Date.now();
    const q: Pending[] = [];
    for (const it of items) {
      const exp = it.n * k;
      let n = Math.floor(exp);
      if (Math.random() < exp - n) n++;
      const vel = Math.max(0.2, Math.min(1, Math.log10(it.avg + 1) / 4));
      for (let i = 0; i < n; i++) q.push({ at: now + Math.random() * WINDOW_MS, pool: it.pool, side: it.side, velocity: vel * (0.8 + Math.random() * 0.2) });
    }
    q.sort((a, b) => a.at - b.at);
    // enforce cap of ~4 notes/sec by dropping near-duplicates in the same 250ms slot
    const out: Pending[] = [];
    let last = 0;
    for (const e of q) {
      if (e.at - last >= 1000 / MAX_NOTES_PER_SEC) {
        out.push(e);
        last = e.at;
      }
    }
    this.queue = out;
  }

  private pump() {
    if (!this.running) return;
    const now = Date.now();
    while (this.queue.length && this.queue[0].at <= now) {
      const ev = this.queue.shift()!;
      if (now - ev.at > 1500) continue; // stale (tab was throttled)
      this.playEvent(ev);
    }
  }

  private playEvent(ev: Pending) {
    const T = this.T;
    const kind = this.mood.scale;
    const list = ev.side === "buy" ? scaleMidis(kind, 72, 91) : scaleMidis(kind, 36, 55);
    const base = hash(ev.pool.poolAddress) % list.length;
    const walk = [0, 0, 0, 1, 2][Math.floor(Math.random() * 5)];
    const midi = list[(base + walk) % list.length];
    const f = T.Frequency(midi, "midi").toFrequency();
    const t = T.now();
    if (ev.side === "buy") this.pluck.triggerAttackRelease(f, "16n", t, ev.velocity);
    else this.thud.triggerAttackRelease(f, "8n", t, ev.velocity);
    const e: NoteEvent = { poolAddress: ev.pool.poolAddress, side: ev.side, velocity: ev.velocity };
    this.noteCbs.forEach((cb) => cb(e));
  }

  duck(on: boolean) {
    if (!this.started) return;
    this.musicGain.gain.rampTo(on ? 0.3 : 1, 0.4);
  }

  /** "Request line!" jingle. Resolves when finished. */
  async playSting(): Promise<void> {
    if (!this.started) return;
    const T = this.T;
    const t = T.now() + 0.05;
    const notes = [72, 76, 79, 84, 79, 84, 88];
    notes.forEach((m, i) => this.sting.triggerAttackRelease(T.Frequency(m, "midi").toFrequency(), "16n", t + i * 0.11, 0.8));
    await new Promise((r) => setTimeout(r, 1100));
  }

  // ---- Clip recorder: two staggered MediaRecorders restarted every 20s; clip returns the one with most audio. ----
  private startRecorders() {
    if (!this.recDest || typeof MediaRecorder === "undefined" || this.recs.length) return;
    this.recs = [this.newRec(), this.newRec()];
    this.recs[1].startedAt = Date.now();
    // stagger: restart rec 1 after 10s
    setTimeout(() => {
      if (this.recs[1]) this.restartRec(1);
    }, 10_000);
    this.recTimer = setInterval(() => {
      this.recs.forEach((r, i) => {
        if (Date.now() - r.startedAt >= 20_000) this.restartRec(i);
      });
    }, 1000);
  }

  private newRec(): Rec {
    const mr = new MediaRecorder(this.recDest!.stream);
    const rec: Rec = { mr, chunks: [], startedAt: Date.now() };
    mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
    mr.start(1000);
    return rec;
  }

  private restartRec(i: number) {
    const old = this.recs[i];
    try {
      old.mr.state !== "inactive" && old.mr.stop();
    } catch {}
    this.recs[i] = this.newRec();
  }

  private stopRecorders() {
    if (this.recTimer) clearInterval(this.recTimer);
    this.recTimer = null;
    this.recs.forEach((r) => {
      try {
        r.mr.state !== "inactive" && r.mr.stop();
      } catch {}
    });
    this.recs = [];
  }

  /** Full music output as a MediaStream (for recording the demo). */
  get stream(): MediaStream | null {
    return this.recDest?.stream ?? null;
  }

  get canClip() {
    return !!this.recDest && typeof MediaRecorder !== "undefined";
  }

  /** Returns a webm blob of roughly the last 10-20s of music, or null. */
  async clip(): Promise<Blob | null> {
    if (!this.recs.length) return null;
    let idx = 0;
    for (let i = 1; i < this.recs.length; i++) if (this.recs[i].startedAt < this.recs[idx].startedAt) idx = i;
    const r = this.recs[idx];
    const done = new Promise<void>((res) => {
      r.mr.addEventListener("stop", () => res(), { once: true });
    });
    try {
      r.mr.stop();
    } catch {
      return null;
    }
    await done;
    const blob = new Blob(r.chunks, { type: r.mr.mimeType || "audio/webm" });
    this.recs[idx] = this.newRec();
    return blob.size ? blob : null;
  }
}
