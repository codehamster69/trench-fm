"use client";
import { useEffect, useRef } from "react";
import type { MutableRefObject, ReactNode } from "react";
import type { Mood, PoolSnapshot } from "@/lib/types";
import type { NoteEvent } from "@/components/MusicEngine";

// "The market as a living orbit": each pool is a dot on a concentric orbit, notes ripple out from their pool,
// and an FFT ring pulses around the station wordmark in the centre.

type Spectrum = { getValue: () => Float32Array | Float32Array[] };
interface Props {
  pools: PoolSnapshot[];
  mood?: Mood;
  on: boolean;
  notes: MutableRefObject<NoteEvent[]>;
  getAnalyser: () => Spectrum | null;
  featured?: { address: string; symbol: string } | null;
  children?: ReactNode;
}

const MINT = [95, 227, 180];
const ROSE = [255, 95, 126];
const VIOLET = [154, 140, 255];
const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const BINS = 64;
const MAX_RIPPLES = 120;
const ORBITS = 4;

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

interface Dot {
  addr: string;
  orbit: number;
  base: number; // base angle (rad)
  dir: number;
  pulse: number; // 0..1, decays
  x: number;
  y: number;
}
interface Ripple {
  live: boolean;
  x: number;
  y: number;
  t: number; // 0..1
  size: number;
  buy: boolean;
}

export default function Visualizer({ pools, mood, on, notes, getAnalyser, featured, children }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ pools, mood, on, featured, getAnalyser });
  live.current = { pools, mood, on, featured, getAnalyser };

  useEffect(() => {
    const cv = canvas.current;
    const box = wrap.current;
    if (!cv || !box) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const c2 = ctx;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      const r = box.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    const dots = new Map<string, Dot>();
    let sig = "";
    const ripples: Ripple[] = Array.from({ length: MAX_RIPPLES }, () => ({ live: false, x: 0, y: 0, t: 1, size: 0, buy: true }));
    let rcur = 0;
    const bars = new Float32Array(BINS);
    let theta = 0;
    let last = performance.now();
    let raf = 0;
    const born = performance.now();

    const syncDots = (pl: PoolSnapshot[]) => {
      const s = pl.map((p) => p.poolAddress).join(",");
      if (s === sig) return;
      sig = s;
      const ranked = [...pl].sort((a, b) => b.liquidityUsd - a.liquidityUsd);
      const seen = new Set<string>();
      ranked.forEach((p, i) => {
        seen.add(p.poolAddress);
        const orbit = Math.min(ORBITS - 1, Math.floor((i * ORBITS) / Math.max(ranked.length, 1)));
        const hv = hash(p.poolAddress);
        const d = dots.get(p.poolAddress);
        if (d) d.orbit = orbit;
        else dots.set(p.poolAddress, { addr: p.poolAddress, orbit, base: ((hv % 3600) / 3600) * Math.PI * 2, dir: orbit % 2 ? -1 : 1, pulse: 0, x: 0, y: 0 });
      });
      for (const k of dots.keys()) if (!seen.has(k)) dots.delete(k);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const L = live.current;
      const rm = reduce.matches;
      syncDots(L.pools);
      const cx = w / 2;
      const cy = h / 2;
      const m = Math.min(w, h);
      const r0 = Math.max(96, m * 0.24); // FFT ring base radius
      const outer = m * 0.47;
      const sx = Math.min(2.4, Math.max(1, (w / h) * 0.6)); // stretch orbits horizontally on wide screens
      const intro = Math.min(1, (now - born) / 1400);
      const ease = 1 - Math.pow(1 - intro, 3);

      c2.clearRect(0, 0, w, h);
      c2.save();
      c2.translate(cx, cy);
      c2.scale(0.9 + 0.1 * ease, 0.9 + 0.1 * ease);
      c2.translate(-cx, -cy);
      c2.globalAlpha = ease;

      // orbit guides
      c2.lineWidth = 1;
      for (let o = 0; o < ORBITS; o++) {
        const rr = r0 + 36 + (o * (outer - r0 - 36)) / (ORBITS - 1);
        c2.strokeStyle = "rgba(35,40,70,0.9)";
        c2.beginPath();
        c2.ellipse(cx, cy, rr * sx, rr, 0, 0, Math.PI * 2);
        c2.stroke();
      }

      // rotation speed follows tempo
      if (!rm) theta += dt * (((L.mood?.bpm ?? 90) / 60) * 0.035);

      // drain note events
      const q = notes.current;
      while (q.length) {
        const n = q.shift()!;
        const d = dots.get(n.poolAddress);
        if (!d) continue;
        d.pulse = 1;
        const rp = ripples[rcur];
        rcur = (rcur + 1) % MAX_RIPPLES;
        rp.live = true;
        rp.x = d.x;
        rp.y = d.y;
        rp.t = 0;
        rp.size = 28 + n.velocity * 70;
        rp.buy = n.side === "buy";
      }

      // dots
      c2.font = "600 13px Manrope, system-ui, sans-serif";
      for (const d of dots.values()) {
        const rr = r0 + 36 + (d.orbit * (outer - r0 - 36)) / (ORBITS - 1);
        const a = d.base + theta * d.dir * (1 / (1 + d.orbit * 0.45));
        d.x = cx + Math.cos(a) * rr * sx;
        d.y = cy + Math.sin(a) * rr;
        d.pulse = Math.max(0, d.pulse - dt * 2.2);
        const isF = L.featured?.address === d.addr;
        const rad = 3 + d.pulse * 3 + (isF ? 1.5 : 0);
        c2.fillStyle = rgba(VIOLET, 0.12 + d.pulse * 0.25);
        c2.beginPath();
        c2.arc(d.x, d.y, rad + 6, 0, Math.PI * 2);
        c2.fill();
        c2.fillStyle = isF ? "#ecebf7" : rgba(VIOLET, 0.9);
        c2.beginPath();
        c2.arc(d.x, d.y, rad, 0, Math.PI * 2);
        c2.fill();
        if (isF && L.featured) {
          c2.fillStyle = "#ecebf7";
          c2.textAlign = d.x > cx ? "left" : "right";
          c2.fillText(`$${L.featured.symbol}`, d.x + (d.x > cx ? 14 : -14), d.y + 4);
        }
      }

      // ripples
      c2.lineWidth = 1.5;
      for (let i = 0; i < MAX_RIPPLES; i++) {
        const rp = ripples[i];
        if (!rp.live) continue;
        rp.t += dt / 1.3;
        if (rp.t >= 1) {
          rp.live = false;
          continue;
        }
        const e = 1 - Math.pow(1 - rp.t, 2);
        const rad = 4 + e * rp.size * (rm ? 0.25 : 1);
        c2.strokeStyle = rgba(rp.buy ? MINT : ROSE, (1 - rp.t) * 0.85);
        c2.beginPath();
        c2.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
        c2.stroke();
      }

      // FFT ring
      let spec: Float32Array | null = null;
      if (L.on) {
        const an = L.getAnalyser();
        if (an) {
          const v = an.getValue();
          spec = Array.isArray(v) ? v[0] : (v as Float32Array);
        }
      }
      const breathe = 0.5 + 0.5 * Math.sin(now / 1100);
      for (let i = 0; i < BINS; i++) {
        let t: number;
        if (spec) {
          const db = spec[i];
          t = Number.isFinite(db) ? Math.min(1, Math.max(0, (db + 95) / 60)) : 0;
          // tilt: highs carry less energy, lift them a touch
          t = Math.min(1, t * (0.85 + (i / BINS) * 0.6));
        } else {
          t = 0.1 + 0.08 * breathe * (0.6 + 0.4 * Math.sin(i * 0.5 + now / 900));
        }
        bars[i] += (t - bars[i]) * (t > bars[i] ? 0.5 : 0.12);
      }
      const N = BINS * 2;
      c2.lineWidth = 2;
      c2.strokeStyle = rgba(VIOLET, 0.95);
      c2.beginPath();
      for (let i = 0; i <= N; i++) {
        const k = i % N;
        const bin = k < BINS ? k : N - 1 - k; // mirror around the ring
        const ang = (k / N) * Math.PI * 2 - Math.PI / 2;
        const rr = r0 + 2 + bars[bin] * Math.min(46, m * 0.1) + (spec ? 0 : breathe * 3);
        const x = cx + Math.cos(ang) * rr;
        const y = cy + Math.sin(ang) * rr;
        if (i === 0) c2.moveTo(x, y);
        else c2.lineTo(x, y);
      }
      c2.closePath();
      c2.stroke();
      c2.lineWidth = 1;
      c2.strokeStyle = rgba(VIOLET, 0.28);
      c2.beginPath();
      c2.arc(cx, cy, r0 - 8 - (spec ? 0 : breathe * 2), 0, Math.PI * 2);
      c2.stroke();

      c2.restore();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [notes]);

  return (
    <div className="viz" ref={wrap}>
      <canvas ref={canvas} className="viz-canvas" aria-hidden />
      <div className="viz-center">{children}</div>
    </div>
  );
}
