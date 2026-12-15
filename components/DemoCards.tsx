"use client";
import { useEffect, useState } from "react";

// Demo mode (?demo=1): timed lower-third title cards that explain the station while it plays,
// so a screen recording needs no voiceover. Optional auto-scroll to the part being explained.
const CARDS: { at: number; text: string; scroll?: string }[] = [
  { at: 0, text: "Trench FM. Solana's long tail, live on air.", scroll: "top" },
  { at: 9, text: "The music IS the market. Every note is a real buy (high) or sell (low) on a Solana DEX pool, via CoinGecko onchain data.", scroll: "dial" },
  { at: 26, text: "Tempo follows 5-minute volume. The key follows buy pressure and SOL's 24h move. Rows light up as their trades play.", scroll: "dial" },
  { at: 44, text: "The DJ only speaks numbers from the CoinGecko API. Every line links to its source pool.", scroll: "captions" },
  { at: 72, text: "Request line: pay 0.001 SOL with a token mint in the memo. The station reads it onchain and puts that token on air.", scroll: "request" },
  { at: 104, text: "Payment verified on Solana, token priced by CoinGecko: price, volume, liquidity, pool age, holder and authority checks.", scroll: "request" },
  { at: 132, text: "Leave the trenches on in the background. Hear the long tail move.", scroll: "how-it-works" },
  { at: 158, text: "Trench FM. github.com/codehamster69/trench-fm. Data by CoinGecko API.", scroll: "top" },
];

export default function DemoCards({ running }: { running: boolean }) {
  const [on, setOn] = useState(false);
  const [t0, setT0] = useState<number | null>(null);
  const [idx, setIdx] = useState(-1);

  useEffect(() => {
    setOn(new URLSearchParams(window.location.search).has("demo"));
  }, []);

  useEffect(() => {
    if (on && running && t0 === null) setT0(Date.now());
  }, [on, running, t0]);

  useEffect(() => {
    if (t0 === null) return;
    const tick = () => {
      const s = (Date.now() - t0) / 1000;
      let i = -1;
      CARDS.forEach((c, k) => {
        if (s >= c.at) i = k;
      });
      setIdx((prev) => {
        if (i !== prev && i >= 0) {
          const target = CARDS[i].scroll;
          if (target === "top") window.scrollTo({ top: 0, behavior: "smooth" });
          else if (target) document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return i;
      });
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [t0]);

  if (!on) return null;
  const card = idx >= 0 ? CARDS[idx] : { text: "Trench FM. Press Tune in." };
  return (
    <div className="demo-card" key={idx}>
      <span className="demo-dot" aria-hidden /> {card.text}
    </div>
  );
}
