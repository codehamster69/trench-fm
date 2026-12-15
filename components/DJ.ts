"use client";
// DJ: speechSynthesis queue + segment rotation. Browser-only; all access guarded.
import type { Broadcast, Segment, SongRequest } from "@/lib/types";
import type { MusicEngine } from "./MusicEngine";

const PLAYED_KEY = "trenchfm.played.v1";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function loadPlayed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(PLAYED_KEY) || "[]"));
  } catch {
    return new Set();
  }
}
function savePlayed(s: Set<string>) {
  try {
    localStorage.setItem(PLAYED_KEY, JSON.stringify([...s].slice(-200)));
  } catch {}
}

export type LineCb = (lineIndex: number, segment: Segment) => void;
export type SegmentCb = (segment: Segment | null) => void;

export class DJ {
  private running = false;
  private loopId = 0;
  private paused = false;
  private broadcast: Broadcast | null = null;
  private requests: SongRequest[] = [];
  private played = new Set<string>();
  private rot = 0;
  private lineCbs: LineCb[] = [];
  private segCbs: SegmentCb[] = [];
  private wake: (() => void) | null = null;

  /** music-only gap between segments, [min, max] ms. Demo mode shortens it. */
  gapMs: [number, number] = [25_000, 40_000];
  /** Wallet mode: speak each segment id once, only when it's new (alerts), otherwise stay quiet. */
  alertsOnly = false;
  private spoken = new Set<string>();

  constructor(private engine: MusicEngine) {}

  onLine(cb: LineCb) {
    this.lineCbs.push(cb);
  }
  onSegment(cb: SegmentCb) {
    this.segCbs.push(cb);
  }

  setBroadcast(b: Broadcast) {
    this.broadcast = b;
    if (this.alertsOnly && b.segments.some((x) => !this.spoken.has(x.id))) this.wake?.();
  }

  setAlertsOnly(on: boolean) {
    if (this.alertsOnly === on) return;
    this.alertsOnly = on;
    this.spoken.clear();
    this.wake?.();
  }

  setRequests(reqs: SongRequest[]) {
    this.requests = reqs;
    if (this.nextRequest()) this.wake?.(); // jump the queue
  }

  private nextRequest(): SongRequest | null {
    const cutoff = Date.now() - 30 * 60_000;
    const list = this.requests
      .filter((r) => r.status === "ok" && r.segment && !this.played.has(r.signature) && new Date(r.at).getTime() > cutoff)
      .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    return list[0] ?? null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.played = loadPlayed();
    const id = ++this.loopId;
    void this.loop(id);
  }

  stop() {
    this.running = false;
    this.loopId++;
    this.wake?.();
    this.cancelSpeech();
    this.engine.duck(false);
    this.segCbs.forEach((cb) => cb(null));
  }

  pause() {
    this.paused = true;
    try {
      window.speechSynthesis?.pause();
    } catch {}
  }
  resume() {
    this.paused = false;
    try {
      window.speechSynthesis?.resume();
    } catch {}
  }

  private cancelSpeech() {
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  }

  private async idle(ms: number, interruptOnRequest: boolean, id: number) {
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms);
      this.wake = () => {
        if (interruptOnRequest || !this.running) {
          clearTimeout(t);
          resolve();
        }
      };
    });
    this.wake = null;
    if (id !== this.loopId) return;
    while (this.paused && id === this.loopId) await sleep(300);
  }

  private async loop(id: number) {
    await this.idle(1500, false, id);
    while (this.running && id === this.loopId) {
      const req = this.nextRequest();
      let seg: Segment | null = null;
      if (req?.segment) {
        this.played.add(req.signature);
        savePlayed(this.played);
        await this.engine.playSting();
        seg = req.segment;
      } else if (this.alertsOnly) {
        seg = this.broadcast?.segments.find((x) => !this.spoken.has(x.id)) ?? null;
        if (seg) this.spoken.add(seg.id);
      } else if (this.broadcast?.segments.length) {
        const segs = this.broadcast.segments;
        seg = segs[this.rot++ % segs.length];
      }
      if (seg && this.running && id === this.loopId) {
        try {
          await this.speak(seg, id);
        } catch {}
      }
      if (!this.running || id !== this.loopId) break;
      const gap = this.alertsOnly ? (seg ? 2500 : 4000) : seg ? this.gapMs[0] + Math.random() * (this.gapMs[1] - this.gapMs[0]) : 3000;
      // a fresh request can cut the music-only gap short after a few seconds
      await this.idle(gap, true, id);
    }
  }

  private pickVoice(): SpeechSynthesisVoice | undefined {
    const voices = window.speechSynthesis?.getVoices() ?? [];
    const en = voices.filter((v) => /^en[-_]/i.test(v.lang));
    const prefs = [/Google UK English Male/i, /Daniel/i, /Samantha/i, /Google US English/i, /Natural|Neural/i, /Alex/i];
    for (const p of prefs) {
      const v = en.find((x) => p.test(x.name));
      if (v) return v;
    }
    return en[0] ?? voices[0];
  }

  /** Speaks every line of a segment; resolves when done. Emits onLine for captions. */
  async speak(segment: Segment, id = this.loopId): Promise<void> {
    this.engine.duck(true);
    this.segCbs.forEach((cb) => cb(segment));
    try {
      for (let i = 0; i < segment.lines.length; i++) {
        if (!this.running || id !== this.loopId) return;
        this.lineCbs.forEach((cb) => cb(i, segment));
        await this.speakLine(segment.lines[i].text);
        await sleep(250);
      }
    } finally {
      this.engine.duck(false);
      this.segCbs.forEach((cb) => cb(null));
    }
  }

  private speakLine(text: string): Promise<void> {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const fallbackMs = Math.max(2500, text.length * 65);
    // Recording mode (?record=1): log each line with its start time and skip live speech,
    // so a recorder can lay down a synced voice track afterwards.
    const rec = typeof window !== "undefined" ? (window as unknown as { __trenchLog?: { t: number; text: string }[] }).__trenchLog : undefined;
    if (rec) {
      rec.push({ t: performance.now(), text });
      return sleep(fallbackMs + 400);
    }
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return sleep(fallbackMs);
    return new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickVoice();
      if (v) u.voice = v;
      u.lang = v?.lang ?? "en-US";
      u.rate = 1.02;
      u.pitch = 0.95;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        resolve();
      };
      const guard = setTimeout(finish, fallbackMs * 3 + 8000);
      u.onend = finish;
      u.onerror = finish;
      synth.speak(u);
    });
  }
}
