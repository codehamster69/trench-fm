import type { Mood, PoolSnapshot, ScriptLine, Segment } from "./types";

// ---------- speakable formatters ----------
export function fmtUsd(n: number): string {
  const a = Math.abs(n);
  const r = (x: number, d: number) => String(parseFloat(x.toFixed(d)));
  if (a >= 1e9) return `${r(a / 1e9, 1)} billion dollars`;
  if (a >= 1e6) return `${r(a / 1e6, 1)} million dollars`;
  if (a >= 1e4) return `${Math.round(a / 1e3)} thousand dollars`;
  if (a >= 1e3) return `${r(a / 1e3, 1)} thousand dollars`;
  return `${Math.round(a)} dollars`;
}
export function fmtPrice(n: number): string {
  if (n >= 1) return `${n.toFixed(2)} dollars`;
  if (n === 0) return "zero dollars";
  const s = n.toPrecision(2);
  return `${Number(s).toFixed(Math.min(12, Math.max(2, 1 - Math.floor(Math.log10(n)))))} dollars`;
}
export function fmtPct(n: number): string {
  const r = Math.round(Math.abs(n));
  if (r === 0) return "flat";
  return `${n > 0 ? "up" : "down"} ${r} percent`;
}
export function fmtAge(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 48) {
    const h = Math.round(hours);
    return `${h} ${h === 1 ? "hour" : "hours"}`;
  }
  return `${Math.round(hours / 24)} days`;
}
export function shortAddr(a: string): string {
  return a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-3)}` : a;
}
function sym(p: { baseSymbol: string }): string {
  return p.baseSymbol.replace(/[^\w$ -]/g, "").slice(0, 12) || "unknown";
}
function hash(...xs: (number | string)[]): string {
  let h = 5381;
  const s = xs.join("|");
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const src = (p: PoolSnapshot) => [{ label: `${p.name} on GeckoTerminal`, url: p.url }];
const pick = <T,>(arr: T[], seed: number): T => arr[Math.abs(Math.floor(seed)) % arr.length];

// ---------- segments ----------
export function buildSegments(
  pools: PoolSnapshot[],
  sol: { priceUsd: number; change24h: number },
  mood: Mood,
): Segment[] {
  const out: Segment[] = [];
  const cgSrc = [{ label: "CoinGecko onchain data", url: "https://www.geckoterminal.com/solana/pools" }];

  // intro / market mood
  const solLine = sol.priceUsd
    ? `SOL is trading at ${sol.priceUsd.toFixed(2)} dollars, ${fmtPct(sol.change24h)} on the day.`
    : "SOL price is playing hide and seek tonight.";
  const moodLines: ScriptLine[] = [
    { text: "You're locked in to Trench FM, the station that never sleeps and never sells. Well, maybe it sells a little.", sources: cgSrc },
    { text: solLine, sources: [{ label: "CoinGecko SOL price", url: "https://www.coingecko.com/en/coins/solana" }] },
    {
      text: `The tape feels ${mood.label.toLowerCase()} right now. ${Math.round(mood.buyRatio * 100)} percent of the last five minutes of trades were buys, so I'm spinning ${mood.bpm} beats per minute in a ${mood.scale} key.`,
      sources: cgSrc,
    },
  ];
  out.push({ id: "market_mood-" + hash(sol.priceUsd, mood.bpm, mood.label), kind: "market_mood", title: `Market mood: ${mood.label}`, lines: moodLines });

  // top movers
  const movers = pools
    .filter((p) => p.source === "trending" && p.liquidityUsd > 20000)
    .sort((a, b) => b.change.h1 - a.change.h1)
    .slice(0, 3);
  if (movers.length) {
    const lines: ScriptLine[] = [{ text: "Top movers on the trending board, only pools with real liquidity make this list.", sources: cgSrc }];
    movers.forEach((p, i) => {
      const lead = ["Leading the pack", "Right behind", "And rounding out the podium"][i];
      lines.push({
        text: `${lead}, ${sym(p)}, ${fmtPct(p.change.h1)} in the last hour, with ${fmtUsd(p.liquidityUsd)} of liquidity behind it.`,
        sources: src(p),
      });
    });
    out.push({ id: "top_movers-" + hash(...movers.map((p) => p.poolAddress + Math.round(p.change.h1))), kind: "top_movers", title: "Top movers", lines, featuredPool: movers[0].poolAddress });
  }

  // fresh launches
  const fresh = pools
    .filter((p) => p.ageHours < 24)
    .sort((a, b) => a.ageHours - b.ageHours)
    .slice(0, 3);
  if (fresh.length) {
    const lines: ScriptLine[] = [{ text: "Fresh off the launchpad. Handle with oven mitts.", sources: cgSrc }];
    fresh.forEach((p) => {
      lines.push({
        text: `${sym(p)} is only ${fmtAge(p.ageHours)} old, holding ${fmtUsd(p.liquidityUsd)} in liquidity, with ${p.m5.buyers} buyers against ${p.m5.sellers} sellers in the last five minutes.`,
        sources: src(p),
      });
    });
    out.push({ id: "fresh_launches-" + hash(...fresh.map((p) => p.poolAddress)), kind: "fresh_launches", title: "Fresh off the launchpad", lines, featuredPool: fresh[0].poolAddress });
  }

  // liquidity warning
  const thin = pools
    .filter((p) => p.h24VolumeUsd > 0 && p.liquidityUsd > 0 && (p.h24VolumeUsd / p.liquidityUsd > 10 || (p.liquidityUsd < 15000 && p.h24VolumeUsd > 50000)))
    .sort((a, b) => b.h24VolumeUsd / b.liquidityUsd - a.h24VolumeUsd / a.liquidityUsd)[0];
  if (thin) {
    const ratio = Math.round(thin.h24VolumeUsd / thin.liquidityUsd);
    out.push({
      id: "liquidity_warning-" + hash(thin.poolAddress, ratio),
      kind: "liquidity_warning",
      title: "Thin ice warning",
      featuredPool: thin.poolAddress,
      lines: [
        { text: "Thin ice alert. Skates off, folks.", sources: cgSrc },
        { text: `${sym(thin)} moved ${fmtUsd(thin.h24VolumeUsd)} in volume today, but only ${fmtUsd(thin.liquidityUsd)} sits in the pool.`, sources: src(thin) },
        { text: `That's about ${ratio} times the liquidity changing hands in a day. Small exits can get ugly fast.`, sources: src(thin) },
      ],
    });
  }
  return out;
}

export function buildRequestSegment(
  token: { symbol: string; priceUsd: number; h24VolumeUsd: number; liquidityUsd: number },
  topPool: PoolSnapshot | null,
  info: any | null,
  payerShort: string,
): Segment {
  const s = token.symbol.replace(/[^\w$ -]/g, "").slice(0, 12) || "unknown";
  const url = topPool?.url || "https://www.geckoterminal.com/solana/pools";
  const sources = [{ label: `${s} on GeckoTerminal`, url }];
  const lines: ScriptLine[] = [
    { text: `Request line is lit up. This one goes out to ${payerShort}, who paid in SOL to hear about ${s}.`, sources },
    { text: `${s} is priced at ${fmtPrice(token.priceUsd)}, with ${fmtUsd(token.h24VolumeUsd)} traded over the last day and ${fmtUsd(token.liquidityUsd)} of liquidity.`, sources },
  ];
  if (topPool) {
    lines.push({ text: `Top pool is ${topPool.name} on ${topPool.dex}, ${fmtAge(topPool.ageHours)} old, ${fmtPct(topPool.change.h24)} in 24 hours.`, sources });
  }
  const warnings: string[] = [];
  const a = info?.attributes ?? info?.data?.attributes ?? info;
  if (a && typeof a === "object") {
    const hc = a.holders?.count;
    const top10 = parseFloat(a.holders?.distribution_percentage?.top_10);
    if (typeof hc === "number") {
      let t = `${hc.toLocaleString("en-US")} holders`;
      if (Number.isFinite(top10)) t += `, and the top ten wallets hold ${Math.round(top10)} percent`;
      lines.push({ text: `Onchain, that's ${t}.`, sources });
      if (Number.isFinite(top10) && top10 > 50) warnings.push("concentrated holders");
    }
    const mint = a.mint_authority, freeze = a.freeze_authority;
    const live = (v: unknown) => typeof v === "string" && v !== "" && v.toLowerCase() !== "no" && v.toLowerCase() !== "null";
    if (live(mint)) { lines.push({ text: "Heads up, the mint authority is still active, so more supply could be printed.", sources }); warnings.push("mint authority active"); }
    if (live(freeze)) { lines.push({ text: "Heads up, the freeze authority is still active, so wallets can be frozen.", sources }); warnings.push("freeze authority active"); }
  }
  let verdict: string;
  if (token.liquidityUsd < 10000) verdict = "Verdict: thin liquidity, careful out there.";
  else if (warnings.length) verdict = `Verdict: liquidity is there, but watch the ${warnings[0]}. Do your own research.`;
  else verdict = "Verdict: nothing screaming at me from this data. Still, do your own research.";
  lines.push({ text: verdict, sources });
  return { id: "request-" + hash(s, token.priceUsd, token.liquidityUsd, payerShort), kind: "request", title: `Request line: $${s}`, lines, featuredPool: topPool?.poolAddress };
}

// ---------- optional LLM polish ----------
export async function polishWithLLM(segment: Segment): Promise<Segment> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return segment;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctrl.signal,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-haiku-4-5",
        max_tokens: 400,
        messages: [{
          role: "user",
          content: `Rewrite each line below in a punchy late-night radio DJ voice. Keep every number and ticker exactly unchanged, add no new facts. Reply with ONLY a JSON array of ${segment.lines.length} strings, same order.\n${JSON.stringify(segment.lines.map((l) => l.text))}`,
        }],
      }),
    });
    clearTimeout(t);
    if (!res.ok) return segment;
    const j: any = await res.json();
    const txt: string = j?.content?.[0]?.text ?? "";
    const arr = JSON.parse(txt.slice(txt.indexOf("["), txt.lastIndexOf("]") + 1));
    if (!Array.isArray(arr) || arr.length !== segment.lines.length || arr.some((x) => typeof x !== "string")) return segment;
    return { ...segment, lines: segment.lines.map((l, i) => ({ ...l, text: arr[i] })) };
  } catch {
    return segment;
  }
}
