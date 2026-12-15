import { NextResponse } from "next/server";
import { getNewPools, getSolPrice, getTrendingPools } from "@/lib/coingecko";
import { fixtureNew, fixtureSol, fixtureTrending } from "@/lib/fixtures";
import { computeMood } from "@/lib/mood";
import { normalizePools } from "@/lib/normalize";
import { buildSegments } from "@/lib/script";
import type { Broadcast, PoolSnapshot } from "@/lib/types";

export const revalidate = 30;
export const dynamic = "force-dynamic";

function merge(trending: PoolSnapshot[], fresh: PoolSnapshot[]): PoolSnapshot[] {
  const seen = new Set<string>();
  const out: PoolSnapshot[] = [];
  for (const p of [...trending.slice(0, 10), ...fresh.slice(0, 5)]) {
    if (seen.has(p.poolAddress)) continue;
    seen.add(p.poolAddress);
    out.push(p);
  }
  return out;
}

export async function GET() {
  const [tr, nw, sp] = await Promise.allSettled([getTrendingPools(), getNewPools(), getSolPrice()]);
  for (const r of [tr, nw, sp]) if (r.status === "rejected") console.error("broadcast fetch failed:", String(r.reason?.message ?? r.reason));

  let pools = merge(
    tr.status === "fulfilled" ? normalizePools(tr.value, "trending") : [],
    nw.status === "fulfilled" ? normalizePools(nw.value, "new") : [],
  );
  let dataMode: Broadcast["dataMode"] = "live";
  let solRaw = sp.status === "fulfilled" ? sp.value?.solana : undefined;
  if (pools.length === 0) {
    pools = merge(normalizePools(fixtureTrending(), "trending"), normalizePools(fixtureNew(), "new"));
    dataMode = "fixture";
    solRaw = solRaw ?? fixtureSol.solana;
  }
  const sol = { priceUsd: Number(solRaw?.usd) || 0, change24h: Number(solRaw?.usd_24h_change) || 0 };
  const mood = computeMood(pools, sol);
  const body: Broadcast = {
    generatedAt: new Date().toISOString(),
    sol,
    pools,
    mood,
    segments: buildSegments(pools, sol, mood),
    dataMode,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "s-maxage=30, stale-while-revalidate=60" } });
}
