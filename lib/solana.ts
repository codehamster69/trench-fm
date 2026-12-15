import { STATION_WALLET } from "./config";
import { clusterApiUrl, Connection, PublicKey } from "@solana/web3.js";
import { getNewPools, getTokenInfo, getTokenWithTopPool, getTrendingPools } from "./coingecko";
import { normalizePools } from "./normalize";
import { buildRequestSegment, shortAddr } from "./script";
import type { RequestsResponse, SongRequest } from "./types";

export type Cluster = "devnet" | "mainnet-beta";

export function getCluster(): Cluster {
  return process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet";
}
export function getPriceSol(): number {
  const n = parseFloat(process.env.NEXT_PUBLIC_REQUEST_PRICE_SOL || "");
  return Number.isFinite(n) && n > 0 ? n : 0.001;
}
export function getConnection(): Connection {
  return new Connection(process.env.SOLANA_RPC_URL || clusterApiUrl(getCluster()), "confirmed");
}

/** First base58-looking 32-44 char string that parses as a PublicKey. */
export function extractMint(memo: string | null | undefined): string | null {
  if (!memo) return null;
  const clean = memo.replace(/^\[\d+\]\s*/, "");
  const m = clean.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g);
  if (!m) return null;
  for (const c of m) {
    try {
      new PublicKey(c);
      return c;
    } catch {}
  }
  return null;
}

/** Fallback when the token endpoint isn't available on the plan: find the mint among trending/new pools. */
async function segmentFromPools(mint: string, payer: string) {
  const [t, n] = await Promise.allSettled([getTrendingPools(), getNewPools()]);
  const pools = [
    ...(t.status === "fulfilled" ? normalizePools(t.value, "trending") : []),
    ...(n.status === "fulfilled" ? normalizePools(n.value, "new") : []),
  ];
  const top = pools.filter((p) => p.baseMint === mint).sort((a, b) => b.liquidityUsd - a.liquidityUsd)[0];
  if (!top) return null;
  return buildRequestSegment(
    { symbol: top.baseSymbol, priceUsd: top.priceUsd, h24VolumeUsd: top.h24VolumeUsd, liquidityUsd: top.liquidityUsd },
    top,
    null,
    shortAddr(payer),
  );
}

async function buildSegmentForMint(mint: string, payer: string) {
  let tok: any = null;
  try {
    tok = await getTokenWithTopPool(mint);
  } catch (e) {
    console.error("token lookup failed, trying pools:", String((e as Error).message));
    return segmentFromPools(mint, payer);
  }
  const info = await getTokenInfo(mint);
  const a = tok?.data?.attributes;
  if (!a) return null;
  const pools = normalizePools({ data: (tok.included || []).filter((i: any) => i?.type === "pool"), included: [] }, "trending");
  const top = pools[0] ?? null;
  const symbol = a.symbol || top?.baseSymbol || "TOKEN";
  const n = (v: any) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
  return buildRequestSegment(
    {
      symbol,
      priceUsd: n(a.price_usd),
      h24VolumeUsd: n(a.volume_usd?.h24) || top?.h24VolumeUsd || 0,
      liquidityUsd: n(a.total_reserve_in_usd) || top?.liquidityUsd || 0,
    },
    top,
    info?.data?.attributes ?? null,
    shortAddr(payer),
  );
}

export async function fetchRequests(): Promise<RequestsResponse> {
  const cluster = getCluster();
  const priceSol = getPriceSol();
  const stationStr = STATION_WALLET;
  const empty = (station: string | null): RequestsResponse => ({ station, cluster, priceSol, requests: [] });
  if (!stationStr) return empty(null);
  try {
    const station = new PublicKey(stationStr);
    const conn = getConnection();
    const sigs = await conn.getSignaturesForAddress(station, { limit: 20 });
    const good = sigs.filter((s) => !s.err);
    if (!good.length) return empty(stationStr);
    const txs = await conn.getParsedTransactions(good.map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    const items: (SongRequest | null)[] = await Promise.all(
      good.map(async (s, i): Promise<SongRequest | null> => {
        const tx = txs[i];
        if (!tx || tx.meta?.err) return null;
        const keys = tx.transaction.message.accountKeys;
        const idx = keys.findIndex((k) => k.pubkey.equals(station));
        if (idx < 0 || !tx.meta) return null;
        const lamports = tx.meta.postBalances[idx] - tx.meta.preBalances[idx];
        const amountSol = lamports / 1e9;
        if (amountSol < priceSol * 0.9) return null;
        const payer = keys[0].pubkey.toString();
        const at = new Date((s.blockTime ?? tx.blockTime ?? Date.now() / 1000) * 1000).toISOString();
        const base = {
          signature: s.signature,
          payer,
          amountSol,
          at,
          cluster,
          explorerUrl: `https://explorer.solana.com/tx/${s.signature}?cluster=${cluster}`,
        };
        const mint = extractMint(s.memo);
        if (!mint) return { ...base, mint: "", status: "invalid_memo" };
        try {
          const segment = await buildSegmentForMint(mint, payer);
          if (!segment) return { ...base, mint, status: "token_not_found" };
          return { ...base, mint, status: "ok", segment };
        } catch (e) {
          console.error("request token lookup failed:", String((e as Error).message));
          return { ...base, mint, status: "token_not_found" };
        }
      }),
    );
    const requests = items.filter((x): x is SongRequest => !!x).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
    return { station: stationStr, cluster, priceSol, requests };
  } catch (e) {
    console.error("requests fetch failed:", String((e as Error).message));
    return empty(stationStr);
  }
}
