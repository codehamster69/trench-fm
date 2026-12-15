import type { Mood, PoolSnapshot } from "./types";

export function computeMood(pools: PoolSnapshot[], sol: { priceUsd: number; change24h: number }): Mood {
  const vol = pools.reduce((s, p) => s + p.m5.volumeUsd, 0);
  const buys = pools.reduce((s, p) => s + p.m5.buys, 0);
  const sells = pools.reduce((s, p) => s + p.m5.sells, 0);
  const trades = buys + sells;
  const buyRatio = trades > 0 ? buys / trades : 0.5;
  // log scale: $1K/5m -> 70 bpm, $1M/5m -> 150 bpm
  const t = Math.min(1, Math.max(0, (Math.log10(Math.max(vol, 1)) - 3) / 3));
  const bpm = Math.round(70 + t * 80);
  // energy: ~2000 trades in 5m across tracked pools saturates
  const energy = Math.min(1, Math.max(0, Math.log10(1 + trades) / Math.log10(2001)));
  const scale = sol.change24h < 0 || buyRatio < 0.48 ? "minor" : "major";
  let label: string;
  if (energy < 0.25) label = "Sleepy";
  else if (buyRatio > 0.6) label = "Euphoric";
  else if (buyRatio < 0.42) label = "Bleeding";
  else label = energy > 0.6 ? "Nervous" : "Grinding";
  return { bpm, scale, energy: Math.round(energy * 100) / 100, buyRatio: Math.round(buyRatio * 1000) / 1000, label };
}
