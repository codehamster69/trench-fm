"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import RequestPanel from "@/components/RequestPanel";
import HowItWorks from "@/components/HowItWorks";
import DemoCards from "@/components/DemoCards";
import type { Broadcast, RequestsResponse, Segment } from "@/lib/types";
import type { MusicEngine, NoteEvent } from "@/components/MusicEngine";
import type { DJ } from "@/components/DJ";

const fmtUsd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
const LEDS = 20;
const VIBES: Record<string, { text: string; emoji: string }> = {
  Sleepy: { text: "dead chat", emoji: "😴" },
  Euphoric: { text: "we're so back", emoji: "🚀" },
  Bleeding: { text: "it's so over", emoji: "💀" },
  Nervous: { text: "lowkey nervous", emoji: "😬" },
  Grinding: { text: "locked in", emoji: "🔒" },
};

export default function Page() {
  const [bc, setBc] = useState<Broadcast | null>(null);
  const [reqs, setReqs] = useState<RequestsResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [phase, setPhase] = useState<"off" | "loading" | "on" | "paused">("off");
  const [caption, setCaption] = useState<{ seg: Segment; line: number } | null>(null);
  const [flash, setFlash] = useState<Record<string, { n: number; side: "buy" | "sell" }>>({});
  const [level, setLevel] = useState(0);
  const [clipMsg, setClipMsg] = useState("");
  const engine = useRef<MusicEngine | null>(null);
  const dj = useRef<DJ | null>(null);
  const levelRef = useRef(0);
  const bcRef = useRef<Broadcast | null>(null);

  const feed = useCallback((b: Broadcast) => {
    engine.current?.setMood(b.mood);
    engine.current?.setPools(b.pools);
    dj.current?.setBroadcast(b);
  }, []);

  // poll broadcast every 30s
  useEffect(() => {
    let alive = true;
    const go = async () => {
      try {
        const r = await fetch("/api/broadcast", { cache: "no-store" });
        if (!r.ok) throw new Error(`broadcast ${r.status}`);
        const b = (await r.json()) as Broadcast;
        if (!alive) return;
        bcRef.current = b;
        setBc(b);
        setErr(null);
        feed(b);
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "offline");
      }
    };
    go();
    const t = setInterval(go, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [feed]);

  // poll requests every 15s
  useEffect(() => {
    let alive = true;
    const go = async () => {
      try {
        const r = await fetch("/api/requests", { cache: "no-store" });
        if (!r.ok) return;
        const d = (await r.json()) as RequestsResponse;
        if (!alive) return;
        setReqs(d);
        dj.current?.setRequests(d.requests);
      } catch {}
    };
    go();
    const t = setInterval(go, 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  // VU meter decay
  useEffect(() => {
    if (phase !== "on") {
      setLevel(0);
      return;
    }
    let raf = 0;
    const loop = () => {
      levelRef.current *= 0.93;
      setLevel(levelRef.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const tuneIn = async () => {
    if (phase === "loading") return;
    if (phase === "on") {
      engine.current?.stop();
      dj.current?.pause();
      setPhase("paused");
      return;
    }
    setPhase("loading");
    try {
      if (!engine.current) {
        const [{ MusicEngine }, { DJ }] = await Promise.all([import("@/components/MusicEngine"), import("@/components/DJ")]);
        const e = new MusicEngine();
        const d = new DJ(e);
        e.onNote((n: NoteEvent) => {
          levelRef.current = Math.min(1, Math.max(levelRef.current, 0.3 + n.velocity * 0.7));
          setFlash((f) => ({ ...f, [n.poolAddress]: { n: (f[n.poolAddress]?.n ?? 0) + 1, side: n.side } }));
        });
        if (new URLSearchParams(window.location.search).has("demo")) d.gapMs = [5_000, 8_000];
        d.onLine((line, seg) => setCaption({ seg, line }));
        d.onSegment((seg) => seg === null && setCaption(null));
        engine.current = e;
        dj.current = d;
        if (new URLSearchParams(window.location.search).has("record")) {
          const w = window as unknown as { __trenchLog?: unknown[]; __trenchEngine?: unknown };
          w.__trenchLog = [];
          w.__trenchEngine = e;
        }
        if (bcRef.current) feed(bcRef.current);
        if (reqs) d.setRequests(reqs.requests);
      }
      await engine.current.start();
      if (bcRef.current) feed(bcRef.current);
      dj.current!.resume();
      dj.current!.start();
      setPhase("on");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Audio failed to start");
      setPhase("off");
    }
  };

  const clip = async () => {
    const blob = await engine.current?.clip();
    if (!blob) {
      setClipMsg("Nothing to clip yet");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `trench-fm-${Date.now()}.webm`;
    a.click();
    setClipMsg("Clip saved (music only)");
    setTimeout(() => setClipMsg(""), 4000);
  };

  const mood = bc?.mood;
  const line = caption ? caption.seg.lines[caption.line] : null;
  const featured = caption?.seg.featuredPool;
  const lit = Math.round(level * LEDS);
  const needle = 4 + (mood?.buyRatio ?? 0.5) * 92;
  const vibe = mood ? VIBES[mood.label] ?? { text: mood.label.toLowerCase(), emoji: "📻" } : null;
  const featSym = bc?.pools.find((p) => p.poolAddress === featured)?.baseSymbol;
  const discLabel = featSym ? `$${featSym}` : vibe ? vibe.emoji : "📻";
  const spinSec = mood ? Math.max(1.2, 60 / mood.bpm * 3) : 6;
  const tickerPools = bc?.pools ?? [];
  const tickerItem = (p: (typeof tickerPools)[number], k: string) => (
    <a key={k} href={p.url} target="_blank" rel="noreferrer" tabIndex={k.startsWith("b") ? -1 : 0} aria-hidden={k.startsWith("b") ? true : undefined}>
      <b>${p.baseSymbol}</b> <span className={p.change.h1 >= 0 ? "up" : "down"}>{fmtPct(p.change.h1)}</span> · liq {fmtUsd(p.liquidityUsd)} · {p.m5.buys} buys / {p.m5.sells} sells
    </a>
  );

  return (
    <main className="shell">
      <header className="top">
        <div className={`onair ${phase === "on" ? "live" : ""}`}>
          <span className="dot" /> {phase === "on" ? "on air" : "off air"}
        </div>
        <div className="readouts">
          <span>{mood ? `${Math.round(mood.bpm)} bpm` : "-- bpm"}</span>
          <span>
            sol {bc ? `$${bc.sol.priceUsd.toFixed(2)}` : "--"}{" "}
            {bc && <b className={bc.sol.change24h >= 0 ? "up" : "down"}>{fmtPct(bc.sol.change24h)}</b>}
          </span>
          <span className={`badge ${bc?.dataMode ?? ""}`}>{bc ? bc.dataMode : "loading"}</span>
        </div>
      </header>

      <div className="ticker" aria-label="live pool ticker">
        <div className="ticker-track">
          {tickerPools.length === 0 ? (
            <span className="muted">scanning the trenches…</span>
          ) : (
            <>
              <div className="ticker-set">{tickerPools.map((p) => tickerItem(p, "a" + p.poolAddress))}</div>
              <div className="ticker-set" aria-hidden>{tickerPools.map((p) => tickerItem(p, "b" + p.poolAddress))}</div>
            </>
          )}
        </div>
      </div>

      <section className="hero">
        <div className="hero-text">
          <p className="tagline">📡 live from the trenches</p>
          <h1 className="wordmark">
            <span>trench</span> <span className="fm">fm</span>
          </h1>
          <p className="freq">104.20 <small>mhz · 24/7 · solana long tail</small></p>
          <p className="sub">{mood ? `${mood.scale} key · buy pressure ${Math.round(mood.buyRatio * 100)}%` : "waiting for signal"}</p>
          <div className="row">
            <button className="tune" onClick={tuneIn} disabled={phase === "loading"}>
              {phase === "off" ? "tune in" : phase === "loading" ? "warming up…" : phase === "on" ? "pause" : "resume"}
            </button>
            {engine.current?.canClip && phase === "on" && (
              <button className="btn" onClick={clip}>
                clip it
              </button>
            )}
          </div>
          {clipMsg && <p className="muted">{clipMsg}</p>}
          {err && <p className="warn">signal trouble: {err}. retrying…</p>}
        </div>
        <div className={`vinyl ${phase === "on" ? "spin" : ""}`} style={{ ["--spin" as string]: `${spinSec}s` }} aria-hidden>
          <i className="g1" />
          <i className="g2" />
          <i className="g3" />
          <div className="disc-label">{discLabel}</div>
        </div>
      </section>

      <section className="vibe" aria-label="vibe check">
        <div className="vibe-head">
          <h2>vibe check</h2>
          <span className="vibe-now">{vibe ? `${vibe.text} ${vibe.emoji}` : "reading the room…"}</span>
        </div>
        <div className="meter" role="img" aria-label={mood ? `buy pressure ${Math.round(mood.buyRatio * 100)} percent` : "no data"}>
          <u style={{ left: `${needle}%` }} />
        </div>
        <div className="meter-ends tiny">
          <span className="down">it&apos;s so over 💀</span>
          <span className="up">we&apos;re so back 🚀</span>
        </div>
        <div className="vu" aria-label="VU meter">
          {Array.from({ length: LEDS }).map((_, i) => (
            <i key={i} className={`${i < lit ? "on" : ""} ${i > LEDS * 0.8 ? "red" : i > LEDS * 0.6 ? "yel" : ""}`} />
          ))}
        </div>
      </section>

      <section className="captions" id="captions">
        <h2>{caption ? caption.seg.title : "live captions"}</h2>
        {caption && line ? (
          <div>
            {caption.seg.lines.map((l, i) => (
              <p key={i} className={i === caption.line ? "cur" : "dim"}>
                {l.text}
                {i === caption.line &&
                  l.sources?.map((s) => (
                    <a key={s.url} className="verify" href={s.url} target="_blank" rel="noreferrer" title={s.label}>
                      receipts ↗
                    </a>
                  ))}
              </p>
            ))}
          </div>
        ) : (
          <p className="muted">{phase === "on" ? "music only for a moment. the dj is up next." : "hit tune in to hear the dj. every claim comes with receipts."}</p>
        )}
      </section>

      <div className="cols">
        <section className="dialist" id="dial">
          <h2>on rotation</h2>
          {!bc && <p className="muted">scanning frequencies…</p>}
          <ul>
            {(bc?.pools ?? []).map((p) => {
              const t = p.m5.buys + p.m5.sells;
              const bp = t ? (p.m5.buys / t) * 100 : 50;
              const f = flash[p.poolAddress];
              return (
                <li key={p.poolAddress} className={p.poolAddress === featured ? "feat" : ""}>
                  <a href={p.url} target="_blank" rel="noreferrer">
                    {f && <span key={f.n} className={`pulse ${f.side}`} />}
                    <b>{p.baseSymbol}</b>
                    <span className={p.change.h1 >= 0 ? "up" : "down"}>{fmtPct(p.change.h1)}</span>
                    <span className="muted">{fmtUsd(p.liquidityUsd)} liq</span>
                    <span className="bar" title={`${p.m5.buys} buys / ${p.m5.sells} sells (5m)`}>
                      <i style={{ width: `${bp}%` }} />
                    </span>
                    <span className="muted tiny">
                      {p.m5.buys}/{p.m5.sells}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
        <div id="request">
          <RequestPanel data={reqs} suggest={(bc?.pools ?? []).filter((p) => !p.baseMint.startsWith("FIX")).map((p) => ({ symbol: p.baseSymbol, mint: p.baseMint }))} />
        </div>
      </div>

      <HowItWorks />

      <DemoCards running={phase === "on"} />
      <footer className="foot">
        <p className="credit">
          data by{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            CoinGecko API
          </a>
        </p>
        <p className="muted">nfa. every number is live onchain data.</p>
        <p className="muted tiny">
          <a href="https://github.com/codehamster69/trench-fm" target="_blank" rel="noreferrer">source on github</a> · built for the Long Tail hackathon (CoinGecko API × Superteam)
        </p>
      </footer>
    </main>
  );
}
