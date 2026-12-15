"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import RequestPanel from "@/components/RequestPanel";
import HowItWorks from "@/components/HowItWorks";
import DemoCards from "@/components/DemoCards";
import Visualizer from "@/components/Visualizer";
import { SAMPLE_WALLET } from "@/components/sample";
import type { Broadcast, Holding, RequestsResponse, Segment, WalletBroadcast } from "@/lib/types";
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

const WALLET_KEY = "trenchfm.wallet.v1";
const ALERT_TAGS: Record<NonNullable<Holding["alert"]>["kind"], { label: string; cls: string }> = {
  pump: { label: "Pumping", cls: "up" },
  dump: { label: "Dumping", cls: "down" },
  sellers: { label: "Sellers", cls: "down" },
  thin_liquidity: { label: "Thin exit", cls: "accent" },
};
const shortAddr = (a: string) => (a.length > 10 ? `${a.slice(0, 4)}\u2026${a.slice(-3)}` : a);
const hhmm = (d: Date | string) => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
interface AlertItem { id: string; at: string; title: string; text: string; sources: { label: string; url: string }[] }
type NotifyState = "off" | "on" | "denied" | "unsupported";
type InstallEvt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const NOTIFY_KEY = "trenchfm.notify.v1";
const SITE = "https://trenchfm.hokora.xyz";

async function notifyAlert(a: { id: string; title: string; text: string; url?: string }) {
  const opts: NotificationOptions & { data?: unknown } = { body: a.text, tag: a.id, icon: "/api/icon?size=192", badge: "/api/icon?size=96", data: { url: a.url ?? "/" } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return void (await reg.showNotification(a.title, opts));
  } catch {}
  try {
    const n = new Notification(a.title, opts);
    n.onclick = () => { window.focus(); if (a.url) window.open(a.url, "_blank"); };
  } catch {}
}
type PhantomProvider = { connect: () => Promise<{ publicKey?: { toString(): string } } | void>; publicKey?: { toString(): string } | null };

function setUrlWallet(w: string | null) {
  try {
    const u = new URL(window.location.href);
    if (w) u.searchParams.set("wallet", w);
    else u.searchParams.delete("wallet");
    window.history.replaceState(null, "", u.toString());
  } catch {}
}

export default function Station({ initialWallet }: { initialWallet?: string } = {}) {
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
  const walletModeRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [wallet, setWallet] = useState<string | null>(null);
  const [wb, setWb] = useState<WalletBroadcast | null>(null);
  const [walletInput, setWalletInput] = useState("");
  const [walletErr, setWalletErr] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const seenAlerts = useRef<Set<string>>(new Set());
  const [notify, setNotify] = useState<NotifyState>("off");
  const notifyRef = useRef<NotifyState>("off");
  const [installEvt, setInstallEvt] = useState<InstallEvt | null>(null);
  const [shareMsg, setShareMsg] = useState("");
  const unseen = useRef(0);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);

  // service worker, saved alert preference, install prompt, title badge
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    let st: NotifyState = "off";
    if (typeof Notification === "undefined") st = "unsupported";
    else if (Notification.permission === "denied") st = "denied";
    else if (Notification.permission === "granted" && localStorage.getItem(NOTIFY_KEY) === "1") st = "on";
    notifyRef.current = st;
    setNotify(st);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as InstallEvt);
    };
    const onVis = () => {
      if (!document.hidden) {
        unseen.current = 0;
        document.title = document.title.replace(/^\(\d+\) /, "");
      }
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // pick the wallet from ?wallet= first, then localStorage
  useEffect(() => {
    let w: string | null = null;
    try {
      w = initialWallet || new URLSearchParams(window.location.search).get("wallet")?.trim() || localStorage.getItem(WALLET_KEY);
    } catch {}
    if (w) {
      setWallet(w);
      setWalletInput(w);
    }
    setReady(true);
  }, []);

  const tuneWallet = (addr: string) => {
    const w = addr.trim();
    if (!w) {
      setWalletErr("Paste a Solana wallet address first.");
      return;
    }
    setWalletErr(null);
    setWalletInput(w);
    if (w === wallet) return;
    setWb(null);
    setBc(null);
    bcRef.current = null;
    seenAlerts.current = new Set();
    setAlerts([]);
    setWalletBusy(true);
    setWallet(w);
    try {
      localStorage.setItem(WALLET_KEY, w);
    } catch {}
    setUrlWallet(w);
  };

  const backToMarket = () => {
    setWallet(null);
    setWb(null);
    setBc(null);
    bcRef.current = null;
    setWalletErr(null);
    setWalletBusy(false);
    setAlerts([]);
    seenAlerts.current = new Set();
    try {
      localStorage.removeItem(WALLET_KEY);
    } catch {}
    setUrlWallet(null);
  };

  const connectPhantom = async () => {
    const w = window as unknown as { phantom?: { solana?: PhantomProvider }; solana?: PhantomProvider };
    const provider = w.phantom?.solana ?? w.solana;
    if (!provider) {
      setWalletErr("Phantom was not found in this browser. Paste your address instead.");
      return;
    }
    try {
      const res = await provider.connect();
      const pk = (res && res.publicKey) || provider.publicKey;
      if (!pk) throw new Error("no key");
      tuneWallet(pk.toString());
    } catch {
      setWalletErr("Phantom did not connect. Paste your address instead.");
    }
  };

  const feed = useCallback((b: Broadcast) => {
    dj.current?.setAlertsOnly(walletModeRef.current);
    engine.current?.setMood(b.mood);
    engine.current?.setPools(b.pools);
    dj.current?.setBroadcast(b);
  }, []);

  // poll broadcast every 30s
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    walletModeRef.current = !!wallet;
    dj.current?.setAlertsOnly(!!wallet);
    const go = async () => {
      try {
        const r = await fetch(wallet ? `/api/bags?wallet=${encodeURIComponent(wallet)}` : "/api/broadcast", { cache: "no-store" });
        if (!r.ok) {
          let msg = `broadcast ${r.status}`;
          if (wallet) {
            const j = (await r.json().catch(() => null)) as { error?: string } | null;
            msg = j?.error || `Could not read that wallet (${r.status})`;
          }
          throw new Error(msg);
        }
        const b = (await r.json()) as Broadcast;
        if (!alive) return;
        bcRef.current = b;
        setBc(b);
        setErr(null);
        if (wallet) {
          const w = b as WalletBroadcast;
          setWb(w);
          setWalletErr(null);
          setWalletBusy(false);
          const fresh: AlertItem[] = [];
          for (const sg of w.segments) {
            if (sg.kind !== "alert" || seenAlerts.current.has(sg.id)) continue;
            seenAlerts.current.add(sg.id);
            fresh.push({ id: sg.id, at: new Date().toISOString(), title: sg.title, text: sg.lines.map((l) => l.text).join(" "), sources: sg.lines.flatMap((l) => l.sources ?? []) });
          }
          if (fresh.length) {
            setAlerts((a) => [...fresh.reverse(), ...a].slice(0, 50));
            if (notifyRef.current === "on") for (const a of fresh) void notifyAlert({ id: a.id, title: a.title, text: a.text, url: a.sources[0]?.url });
            if (document.hidden) {
              unseen.current += fresh.length;
              document.title = `(${unseen.current}) ${document.title.replace(/^\(\d+\) /, "")}`;
            }
          }
        }
        feed(b);
      } catch (e) {
        if (!alive) return;
        const m = e instanceof Error ? e.message : "offline";
        if (wallet) {
          setWalletErr(m);
          setWalletBusy(false);
        } else setErr(m);
      }
    };
    go();
    const t = setInterval(go, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [feed, ready, wallet]);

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
        d.onSegment((seg) => {
          if (seg === null) setCaption(null);
          else if (seg.kind === "alert") void e.playSting();
        });
        engine.current = e;
        dj.current = d;
        if (new URLSearchParams(window.location.search).has("record")) {
          const w = window as unknown as { __trenchLog?: unknown[]; __trenchEngine?: unknown };
          w.__trenchLog = [];
          w.__trenchEngine = e;
        }
        d.setAlertsOnly(walletModeRef.current);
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

  const enableAlerts = async () => {
    if (notify === "on") {
      notifyRef.current = "off";
      setNotify("off");
      try { localStorage.removeItem(NOTIFY_KEY); } catch {}
      return;
    }
    if (typeof Notification === "undefined") return setNotify("unsupported");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      notifyRef.current = perm === "denied" ? "denied" : "off";
      setNotify(notifyRef.current);
      return;
    }
    notifyRef.current = "on";
    setNotify("on");
    try { localStorage.setItem(NOTIFY_KEY, "1"); } catch {}
    const latest = alerts[0];
    void notifyAlert(
      latest
        ? { id: `on-${latest.id}`, title: `Alerts on. Latest: ${latest.title}`, text: latest.text, url: latest.sources[0]?.url }
        : { id: "alerts-on", title: "Alerts are on", text: "Trench FM will ping you here when something you hold pumps, dumps, gets hit by sellers or runs thin." },
    );
  };

  const install = async () => {
    if (!installEvt) return;
    await installEvt.prompt();
    setInstallEvt(null);
  };

  const shareUrl = wallet ? `${SITE}/w/${wallet}` : SITE;
  const shareText = wb
    ? `My Solana bags, on air: ${fmtUsd(wb.totalUsd)} across ${wb.holdings.length} tokens, ${(() => { const n = wb.holdings.filter((h) => h.alert).length; return `${n} live ${n === 1 ? "alert" : "alerts"}`; })()}. Tune in:`
    : "Your Solana bags, on air. Tune in:";
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareMsg("Link copied");
    } catch {
      setShareMsg(shareUrl);
    }
    setTimeout(() => setShareMsg(""), 3000);
  };

  // lock-screen and media-key controls where the browser supports them
  useEffect(() => {
    const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
    if (!ms || typeof MediaMetadata === "undefined") return;
    const latest = alerts[0];
    ms.metadata = new MediaMetadata({
      title: latest ? latest.title : wb ? `Your bags, ${fmtUsd(wb.totalUsd)}` : "Market station",
      artist: wallet ? `Trench FM 104.2, tuned to ${shortAddr(wallet)}` : "Trench FM 104.2",
      artwork: [{ src: "/api/icon?size=512", sizes: "512x512", type: "image/png" }],
    });
    ms.playbackState = phase === "on" ? "playing" : phase === "off" ? "none" : "paused";
  }, [alerts, wb, wallet, phase]);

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
        <div className="hero-copy">
          <h1 className={`headline ${wallet ? "sr" : ""}`}>
            <span className="hl" style={{ ["--i" as string]: 0 }}>Your bags,</span>
            <span className="hl" style={{ ["--i" as string]: 1 }}>on air.</span>
          </h1>
          {!wallet && (
            <p className="lede rise" style={{ ["--i" as string]: 2 }}>
              Leave it on while you work. Trench FM plays your wallet&apos;s tokens as music and only speaks up when something you hold pumps, dumps, gets hit by sellers or runs thin on liquidity.
            </p>
          )}
          <div className="tune rise" id="tune" aria-label="Tune to your wallet" style={{ ["--i" as string]: 3 }}>
            {wallet ? (
              <div className="portfolio">
                <p className="tuned">{wb ? `Tuned to ${shortAddr(wb.wallet)}` : `Tuning to ${shortAddr(wallet)}`}</p>
                <p className="total">{wb ? fmtUsd(wb.totalUsd) : walletBusy ? "Reading\u2026" : "--"}</p>
                {wb && (
                  <p className="muted counts">
                    {wb.holdings.length} {wb.holdings.length === 1 ? "token" : "tokens"}, {wb.holdings.filter((h) => h.alert).length} {wb.holdings.filter((h) => h.alert).length === 1 ? "alert" : "alerts"}
                  </p>
                )}
                <div className="row pocket">
                  <button type="button" className={`btn ${notify === "on" ? "on" : ""}`} onClick={enableAlerts} disabled={notify === "unsupported" || notify === "denied"} aria-pressed={notify === "on"}>
                    {notify === "on" ? "Alerts on this device" : "Alert me on this device"}
                  </button>
                  {installEvt && <button type="button" className="btn" onClick={install}>Install app</button>}
                  <a className="btn" href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer">Share my station</a>
                </div>
                <p className="muted tune-note" hidden={notify !== "denied" && notify !== "unsupported"}>
                  {notify === "denied"
                    ? "Notifications are blocked for this site. Allow them in your browser settings to get alerts."
                    : notify === "unsupported"
                      ? "This browser can't show notifications. On iPhone, add Trench FM to your Home Screen first."
                      : notify === "on"
                        ? "Keep Trench FM open in a background tab or installed as an app, and alerts reach you as notifications."
                        : "Get a notification when something you hold needs you, even with this tab in the background."}
                </p>
                <div className="row">
                  <button type="button" className="btn quiet" onClick={backToMarket}>Back to the market station</button>
                </div>
              </div>
            ) : (
              <form
                className="tune-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  tuneWallet(walletInput);
                }}
              >
                <label htmlFor="wallet-in" className="sr">Solana wallet address</label>
                <div className="field">
                  <input id="wallet-in" value={walletInput} onChange={(e) => setWalletInput(e.target.value)} placeholder="Solana wallet address" autoComplete="off" spellCheck={false} />
                  <button type="submit" className="btn go">Tune in to my wallet</button>
                </div>
                <div className="row tune-actions">
                  <button type="button" className="btn" onClick={connectPhantom}>Connect Phantom</button>
                  {SAMPLE_WALLET && (
                    <button type="button" className="btn" onClick={() => tuneWallet(SAMPLE_WALLET)}>Try a sample wallet</button>
                  )}
                </div>
                <p className="muted tune-note">Read only. We never ask for a signature. Or just press play on the market station.</p>
              </form>
            )}
            {walletErr && <p className="warn" role="alert">{walletErr}</p>}
          </div>
          <div className="hero-foot">
            <p className="hero-credit">
              Data by{" "}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
                CoinGecko API
              </a>
            </p>
            {engine.current?.canClip && phase === "on" && (
              <button className="btn" onClick={clip}>
                Clip it
              </button>
            )}
            {clipMsg && <span className="muted">{clipMsg}</span>}
            {err && !wallet && <span className="warn">Signal trouble: {err}. Retrying.</span>}
          </div>
        </div>

        <div className="hero-viz">
          <div className="aurora" aria-hidden />
          <Visualizer pools={bc?.pools ?? []} mood={mood} on={phase === "on"} notes={notes} getAnalyser={getAnalyser} featured={featured && featSym ? { address: featured, symbol: featSym } : null}>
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
        </div>
      </section>

      <section className="captions" id="captions" aria-label="Live captions">
        <p className="cap-title">{caption ? caption.seg.title : "Now speaking"}</p>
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
            <p className="ly idle">
              {wallet
                ? phase === "on"
                  ? "Quiet is good. The DJ only speaks when something you hold needs a look."
                  : "Tune in to hear your bags. The DJ stays silent unless something needs you."
                : phase === "on"
                  ? "Music only for a moment. The DJ is up next."
                  : "Tune in to hear the DJ. Every number links to its source."}
            </p>
          </div>
        )}
        {wallet && (
          <div className="alerts" aria-label="Alerts">
            <h3>Alerts</h3>
            {alerts.length === 0 ? (
              <p className="muted">No alerts this session.</p>
            ) : (
              <ul>
                {alerts.map((a) => (
                  <li key={a.id}>
                    <time className="muted mono">{hhmm(a.at)}</time>
                    <span>
                      {a.text}
                      {a.sources.slice(0, 1).map((src) => (
                        <a key={src.url} className="verify" href={src.url} target="_blank" rel="noreferrer" title={src.label}>Source</a>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="pocket-sec" id="pocket" aria-labelledby="pocket-h">
        <div className="phone" aria-label="Preview of Trench FM alerts on a phone lock screen">
          <div className="phone-notch" aria-hidden />
          <p className="lock-date">{now ? now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }) : "\u00a0"}</p>
          <p className="lock-time">{now ? now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: false }) : "\u00a0"}</p>
          <ul className="notifs">
            {(() => {
              const list = wb
                ? wb.holdings
                    .filter((h) => h.alert)
                    .slice(0, 3)
                    .map((h) => ({ id: `${h.mint}-${h.alert!.kind}`, title: `${h.symbol} ${ALERT_TAGS[h.alert!.kind].label.toLowerCase()}`, text: h.alert!.text, cls: ALERT_TAGS[h.alert!.kind].cls }))
                : [];
              if (!wallet)
                return (
                  <li className="notif idle">
                    <b>Trench FM</b>
                    <span>Tune to a wallet and its alerts show up here.</span>
                  </li>
                );
              if (!wb) return <li className="notif idle"><b>Trench FM</b><span>Reading your wallet{"\u2026"}</span></li>;
              if (list.length === 0)
                return (
                  <li className="notif idle">
                    <b>All quiet</b>
                    <span>Nothing you hold needs you right now. Trench FM will ping you when it does.</span>
                  </li>
                );
              return list.map((n, i) => (
                <li key={n.id} className={`notif ${n.cls}`} style={{ ["--i" as string]: i }}>
                  <span className="notif-head">
                    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
                      <circle cx="10" cy="10" r="8.5" fill="none" stroke="#9a8cff" strokeWidth="1.5" />
                      <circle cx="10" cy="10" r="5" fill="none" stroke="#5fe3b4" strokeWidth="1.5" />
                      <circle cx="10" cy="10" r="2" fill="#ff5f7e" />
                    </svg>
                    Trench FM <i>now</i>
                  </span>
                  <b>{n.title}</b>
                  <span className="notif-body">{n.text}</span>
                </li>
              ));
            })()}
          </ul>
          <p className="lock-hint" aria-hidden>{phase === "on" ? "Playing your bags" : "Off air"}</p>
        </div>

        <div className="pocket-copy">
          <h2 id="pocket-h">Your bags, in your pocket.</h2>
          <p className="lede">Close the tab, keep working. When something you hold pumps, dumps, gets hit by sellers or runs thin, it reaches you as a notification, and the link opens the pool on CoinGecko.</p>

          <div className="pocket-item">
            <h3>Alerts on this device</h3>
            <button
              type="button"
              role="switch"
              aria-checked={notify === "on"}
              className={`switch ${notify === "on" ? "on" : ""}`}
              onClick={wallet ? enableAlerts : () => tuneWallet(SAMPLE_WALLET)}
              disabled={notify === "unsupported" || notify === "denied"}
            >
              <span className="knob" aria-hidden />
              {!wallet ? "Tune to a wallet first" : notify === "on" ? "On, watching your bags" : "Off, tap to turn on"}
            </button>
            {notify === "denied" && <p className="muted small">Notifications are blocked for this site. Allow them in your browser settings.</p>}
            {notify === "unsupported" && <p className="muted small">This browser can&apos;t show notifications. On iPhone, add Trench FM to your Home Screen first.</p>}
          </div>

          <div className="pocket-item">
            <h3>Install it like an app</h3>
            {installEvt ? (
              <button type="button" className="btn" onClick={install}>Install Trench FM</button>
            ) : (
              <p className="muted small">On iPhone, tap Share, then Add to Home Screen. On Android or desktop Chrome, use Install in the browser menu.</p>
            )}
          </div>

          <div className="pocket-item">
            <h3>Share your station</h3>
            {wallet ? (
              <>
                <a className="share-card" href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer" aria-label="Post your station card to X">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/card?wallet=${encodeURIComponent(wallet)}`} alt={`Share card for ${shortAddr(wallet)}: total value, top holdings and alerts`} width={1200} height={630} loading="lazy" />
                </a>
                <div className="row">
                  <a className="btn" href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer">Post to X</a>
                  <button type="button" className="btn" onClick={copyLink}>Copy link</button>
                  {shareMsg && <span className="muted small share-msg">{shareMsg}</span>}
                </div>
              </>
            ) : (
              <p className="muted small">Every wallet gets its own link with a live card of its bags and alerts.</p>
            )}
          </div>
        </div>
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
          {wallet ? (
            <>
              <h2>Your bags</h2>
              {wb ? (
                <div className="bags-head">
                  <p className="bags-total">{fmtUsd(wb.totalUsd)}</p>
                  <p className="muted">
                    {wb.holdings.length} {wb.holdings.length === 1 ? "token" : "tokens"}, updated {hhmm(wb.generatedAt)}
                  </p>
                  {wb.skipped > 0 && <p className="muted">{wb.skipped} dust or unpriced tokens hidden</p>}
                </div>
              ) : walletErr ? (
                <p className="warn">{walletErr}</p>
              ) : (
                <p className="muted">Reading your wallet{"\u2026"}</p>
              )}
              <ul>
                {(wb?.holdings ?? []).map((h) => {
                  const p = h.pool;
                  const t = p.m5.buys + p.m5.sells;
                  const bp = t ? (p.m5.buys / t) * 100 : 50;
                  const f = flash[p.poolAddress];
                  const tag = h.alert ? ALERT_TAGS[h.alert.kind] : null;
                  return (
                    <li key={h.mint} className={p.poolAddress === featured ? "feat" : ""}>
                      <a href={p.url} target="_blank" rel="noreferrer" title={h.alert?.text}>
                        {f && <span key={f.n} className={`pulse ${f.side}`} aria-hidden />}
                        <span className="sym">
                          <b>{h.symbol}</b>
                          {tag && <span className={`atag ${tag.cls}`}>{tag.label}</span>}
                        </span>
                        <span>{fmtUsd(h.valueUsd)}</span>
                        <span className={p.change.h1 >= 0 ? "up" : "down"}>{fmtPct(p.change.h1)}</span>
                        <span className="split" title={`${p.m5.buys} buys, ${p.m5.sells} sells (5m)`}>
                          <i style={{ width: `${bp}%` }} />
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
              {wb && wb.holdings.length === 0 && <p className="muted">No priced tokens found in this wallet.</p>}
            </>
          ) : (
            <>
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
            </>
          )}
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
