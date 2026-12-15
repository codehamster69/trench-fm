import type { PoolSnapshot } from "./types";

export function num(v: unknown): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
}
export function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}
const strip = (id?: string) => (id ? id.replace(/^solana_/, "") : "");

/** Map one JSON:API pool object (+ included tokens) to a PoolSnapshot. */
export function normalizePool(pool: any, included: any[] | undefined, source: "trending" | "new"): PoolSnapshot | null {
  const a = pool?.attributes;
  if (!a) return null;
  const address: string = a.address || strip(pool.id);
  if (!address) return null;
  const baseId: string | undefined = pool.relationships?.base_token?.data?.id;
  const tok = (included || []).find((i) => i?.id === baseId && i?.type === "token");
  const name: string = a.name || "";
  const baseSymbol: string = tok?.attributes?.symbol || name.split(" / ")[0] || "???";
  const baseMint = strip(baseId) || tok?.attributes?.address || "";
  const created: string = a.pool_created_at || new Date().toISOString();
  const ageMs = Date.now() - new Date(created).getTime();
  const tx = a.transactions || {};
  const vol = a.volume_usd || {};
  const pc = a.price_change_percentage || {};
  return {
    poolAddress: address,
    name,
    baseSymbol,
    baseMint,
    dex: pool.relationships?.dex?.data?.id || "unknown",
    priceUsd: num(a.base_token_price_usd),
    fdvUsd: numOrNull(a.fdv_usd),
    marketCapUsd: numOrNull(a.market_cap_usd),
    liquidityUsd: num(a.reserve_in_usd),
    createdAt: created,
    ageHours: Number.isFinite(ageMs) ? Math.max(0, ageMs / 3600000) : 0,
    change: { m5: num(pc.m5), h1: num(pc.h1), h24: num(pc.h24) },
    m5: {
      buys: num(tx.m5?.buys),
      sells: num(tx.m5?.sells),
      buyers: num(tx.m5?.buyers),
      sellers: num(tx.m5?.sellers),
      volumeUsd: num(vol.m5),
    },
    h1: { buys: num(tx.h1?.buys), sells: num(tx.h1?.sells), volumeUsd: num(vol.h1) },
    h24VolumeUsd: num(vol.h24),
    source,
    url: `https://www.geckoterminal.com/solana/pools/${address}`,
  };
}

export function normalizePools(resp: any, source: "trending" | "new"): PoolSnapshot[] {
  const data: any[] = Array.isArray(resp?.data) ? resp.data : [];
  return data.map((p) => normalizePool(p, resp?.included, source)).filter((p): p is PoolSnapshot => !!p);
}
