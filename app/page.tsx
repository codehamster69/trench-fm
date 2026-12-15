"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import RequestPanel from "@/components/RequestPanel";
import HowItWorks from "@/components/HowItWorks";
import DemoCards from "@/components/DemoCards";
import Visualizer from "@/components/Visualizer";
import type { Broadcast, RequestsResponse, Segment } from "@/lib/types";
import type { MusicEngine, NoteEvent } from "@/components/MusicEngine";
import type { DJ } from "@/components/DJ";

const fmtUsd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
const MOODS: Record<string, string> = {
  Sleepy: "Quiet market",
  Euphoric: "Buyers in control",
  Bleeding: "Sellers in control",
  Nervous: "Choppy",
  Grinding: "Steady grind",
};

export default function Page() {
  const [bc, setBc] = useState<Broadcast | null>(null);
  const [reqs, setReqs] = useState<RequestsResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [phase, setPhase] = useState<"off" | "loading" | "on" | "paused">("off");
  const [caption, setCaption] = useState<{ seg: Segment; line: number } | null>(null);
  const [flash, setFlash] = useState<Record<string, { n: number; side: "buy" | "sell" }>>({});
  const [clipMsg, setClipMsg] = useState("");
  const engine = useRef<MusicEngine | null>(null);
  const dj = useRef<DJ | null>(null);
  const notes = useRef<NoteEvent[]>([]);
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
          if (notes.current.length < 200) notes.current.push(n);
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
  const cur = caption ? caption.seg.lines[caption.line] : null;
  const prevLine = caption && caption.line > 0 ? caption.seg.lines[caption.line - 1] : null;
  const nextLine = caption ? caption.seg.lines[caption.line + 1] ?? null : null;
  const featured = caption?.seg.featuredPool;
  const featSym = bc?.pools.find((p) => p.poolAddress === featured)?.baseSymbol;
  const moodText = mood ? MOODS[mood.label] ?? mood.label : "Reading the market";
  const ratio = mood?.buyRatio ?? 0.5;
  const getAnalyser = useCallback(() => engine.current?.getAnalyser() ?? null, []);
  const playLabel = phase === "off" ? "Tune in" : phase === "loading" ? "Warming up" : phase === "on" ? "Pause" : "Resume";

  return (
    <main className="shell">
      <header className="top">
        <span className="brand">Trench FM</span>
        <div className="readouts">
          <span className={`status ${phase === "on" ? "live" : ""}`}>
            <i className="dot" aria-hidden /> {phase === "on" ? "Live" : "Off air"}
          </span>
          <span>
            SOL {bc ? `$${bc.sol.priceUsd.toFixed(2)}` : "--"}{" "}
            {bc && <b className={bc.sol.change24h >= 0 ? "up" : "down"}>{fmtPct(bc.sol.change24h)}</b>}
          </span>
          <span>{mood ? `${Math.round(mood.bpm)} bpm` : "-- bpm"}</span>
          {bc?.dataMode === "fixture" && <span className="sample">Sample data</span>}
        </div>
      </header>

      <section className="hero" aria-label="Station">
        <Visualizer pools={bc?.pools ?? []} mood={mood} on={phase === "on"} notes={notes} getAnalyser={getAnalyser} featured={featured && featSym ? { address: featured, symbol: featSym } : null}>
          <h1 className="wordmark">Trench FM</h1>
          <p className="freq">104.2</p>
          <button className={`play ${phase === "off" || phase === "paused" ? "invite" : ""}`} onClick={tuneIn} disabled={phase === "loading"} aria-label={playLabel}>
            {phase === "on" ? (
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
            )}
          </button>
          <span className="play-label" aria-hidden>{playLabel}</span>
        </Visualizer>
        <p className="hero-credit">
          Data by{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            CoinGecko API
          </a>
        </p>
        <div className="hero-actions">
          {engine.current?.canClip && phase === "on" && (
            <button className="btn" onClick={clip}>
              Clip it
            </button>
          )}
          {clipMsg && <span className="muted">{clipMsg}</span>}
          {err && <span className="warn">Signal trouble: {err}. Retrying.</span>}
        </div>
      </section>

      <section className="captions" id="captions" aria-label="Live captions">
        <p className="cap-title">{caption ? caption.seg.title : "Live captions"}</p>
        {caption && cur ? (
          <div className="lyrics">
            <p className="ly prev" key={`p${caption.seg.id}-${caption.line}`}>{prevLine?.text ?? "\u00a0"}</p>
            <p className="ly cur" key={`c${caption.seg.id}-${caption.line}`} aria-live="polite">
              {cur.text}
              {cur.sources?.map((s) => (
                <a key={s.url} className="verify" href={s.url} target="_blank" rel="noreferrer" title={s.label}>
                  Source
                </a>
              ))}
            </p>
            <p className="ly next" key={`n${caption.seg.id}-${caption.line}`}>{nextLine?.text ?? "\u00a0"}</p>
          </div>
        ) : (
          <div className="lyrics">
            <p className="ly idle">{phase === "on" ? "Music only for a moment. The DJ is up next." : "Tune in to hear the DJ. Every number links to its source."}</p>
          </div>
        )}
      </section>

      <section className="pressure" aria-label="Buy pressure">
        <div className="pressure-head">
          <h2>Buy pressure</h2>
          <span className="mood-now">{moodText}</span>
        </div>
        <div className="track" role="img" aria-label={mood ? `Buy pressure ${Math.round(ratio * 100)} percent` : "No data"}>
          <span className="marker" style={{ ["--r" as string]: ratio }} />
        </div>
        <div className="track-ends">
          <span>Sellers</span>
          <span>Buyers</span>
        </div>
      </section>

      <div className="cols">
        <section className="dialist" id="dial">
          <h2>On rotation</h2>
          {!bc && <p className="muted">Scanning pools.</p>}
          <ul>
            {(bc?.pools ?? []).map((p) => {
              const t = p.m5.buys + p.m5.sells;
              const bp = t ? (p.m5.buys / t) * 100 : 50;
              const f = flash[p.poolAddress];
              return (
                <li key={p.poolAddress} className={p.poolAddress === featured ? "feat" : ""}>
                  <a href={p.url} target="_blank" rel="noreferrer">
                    {f && <span key={f.n} className={`pulse ${f.side}`} aria-hidden />}
                    <b>{p.baseSymbol}</b>
                    <span className={p.change.h1 >= 0 ? "up" : "down"}>{fmtPct(p.change.h1)}</span>
                    <span className="muted">{fmtUsd(p.liquidityUsd)}</span>
                    <span className="split" title={`${p.m5.buys} buys, ${p.m5.sells} sells (5m)`}>
                      <i style={{ width: `${bp}%` }} />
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
        <p>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>
        </p>
        <p className="muted">Every number is live onchain data. Not financial advice.</p>
        <p>
          <a href="https://github.com/codehamster69/trench-fm" target="_blank" rel="noreferrer">GitHub</a>
        </p>
      </footer>
    </main>
  );
}
