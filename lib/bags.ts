// "Your bags, on air": read a wallet's SPL holdings on Solana mainnet, price each with its top pool
// from the CoinGecko onchain API, and turn real changes into short spoken alerts.
import { Connection, PublicKey } from "@solana/web3.js";
import { cgFetch, getSolPrice } from "./coingecko";
import { normalizePool } from "./normalize";
import { computeMood } from "./mood";
import { fmtPct, fmtUsd } from "./script";
import type { Holding, PoolSnapshot, Segment, WalletBroadcast } from "./types";

const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const WSOL = "So11111111111111111111111111111111111111112";

function mainnet(): Connection {
  return new Connection(process.env.SOLANA_MAINNET_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
}

/** Mints the wallet holds with a non-zero balance, largest raw amounts first. */
export async function getHoldings(owner: PublicKey): Promise<{ mint: string; amount: number }[]> {
  try {
    return await readHoldings(owner);
  } catch {
    await new Promise((r) => setTimeout(r, 1200)); // public RPC rate limits: one retry
    return readHoldings(owner);
  }
}

async function readHoldings(owner: PublicKey): Promise<{ mint: string; amount: number }[]> {
  const conn = mainnet();
  const [a, b] = await Promise.allSettled([
    conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM }),
    conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022 }),
  ]);
  if (a.status === "rejected" && b.status === "rejected") throw new Error("Solana RPC refused the wallet lookup");
  const byMint = new Map<string, number>();
  for (const r of [a, b]) {
    if (r.status !== "fulfilled") continue;
    for (const acc of r.value.value) {
      const info = (acc.account.data as any)?.parsed?.info;
      const mint: string | undefined = info?.mint;
      const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
      if (!mint || !(amt > 0)) continue;
      byMint.set(mint, (byMint.get(mint) ?? 0) + amt);
    }
  }
  // SOL itself is priced as wrapped SOL
  try {
    const lamports = await conn.getBalance(owner);
    if (lamports > 0) byMint.set(WSOL, (byMint.get(WSOL) ?? 0) + lamports / 1e9);
  } catch {}
  return [...byMint.entries()].map(([mint, amount]) => ({ mint, amount }));
}

/** Top pool per mint, via the multi-token endpoint (30 per call). */
async function topPools(mints: string[]): Promise<Map<string, { symbol: string; pool: PoolSnapshot }>> {
  const out = new Map<string, { symbol: string; pool: PoolSnapshot }>();
  for (let i = 0; i < mints.length; i += 30) {
    const chunk = mints.slice(i, i + 30);
    let resp: any;
    try {
      resp = await cgFetch(`/onchain/networks/solana/tokens/multi/${chunk.join(",")}?include=top_pools`, 30);
    } catch (e) {
      console.error("tokens/multi failed:", String((e as Error).message));
      continue;
    }
    const included: any[] = Array.isArray(resp?.included) ? resp.included : [];
    const poolsById = new Map(included.filter((x) => x?.type === "pool").map((p) => [p.id, p]));
    for (const t of Array.isArray(resp?.data) ? resp.data : []) {
      const a = t?.attributes;
      if (!a?.address) continue;
      const poolId = t.relationships?.top_pools?.data?.[0]?.id;
      const raw = poolsById.get(poolId);
      if (!raw) continue;
      // make sure the holding's token is the pool's base for pricing
      const snap = normalizePool(raw, [{ id: `solana_${a.address}`, type: "token", attributes: { symbol: a.symbol } }], "trending");
      if (!snap) continue;
      const isBase = snap.baseMint === a.address;
      const price = isBase ? snap.priceUsd : Number(a.price_usd) || 0;
      out.set(a.address, {
        symbol: a.symbol || snap.baseSymbol,
        pool: { ...snap, source: "wallet", baseSymbol: a.symbol || snap.baseSymbol, baseMint: a.address, priceUsd: price },
      });
    }
  }
  return out;
}

function alertFor(h: Omit<Holding, "alert">): Holding["alert"] {
  const p = h.pool;
  const sym = h.symbol;
  const val = fmtUsd(h.valueUsd);
  if (p.change.m5 >= 8 || p.change.h1 >= 25)
    return { kind: "pump", text: `Heads up. Your ${sym} is ${p.change.m5 >= 8 ? `${fmtPct(p.change.m5)} in the last five minutes` : `${fmtPct(p.change.h1)} in the last hour`}. Your position is now worth ${val}.` };
  if (p.change.m5 <= -8 || p.change.h1 <= -20)
    return { kind: "dump", text: `Heads up. Your ${sym} is ${p.change.m5 <= -8 ? `${fmtPct(p.change.m5)} in the last five minutes` : `${fmtPct(p.change.h1)} in the last hour`}. Your position is now worth ${val}.` };
  if (p.m5.sells >= 10 && p.m5.sells >= 2 * Math.max(1, p.m5.buys))
    return { kind: "sellers", text: `Sell pressure on your ${sym}. ${p.m5.sells} sells against ${p.m5.buys} buys in five minutes. You hold ${val}.` };
  if (h.valueUsd >= 25 && p.liquidityUsd < 15_000)
    return { kind: "thin_liquidity", text: `Exit check on your ${sym}. Its top pool has only ${fmtUsd(p.liquidityUsd)} of liquidity, against your ${val}. Selling could move the price a lot.` };
  return undefined;
}

export async function buildWalletBroadcast(wallet: string): Promise<WalletBroadcast> {
  const owner = new PublicKey(wallet);
  const [held, solResp] = await Promise.all([getHoldings(owner), getSolPrice().catch(() => null)]);
  const sol = { priceUsd: Number(solResp?.solana?.usd ?? 0), change24h: Number(solResp?.solana?.usd_24h_change ?? 0) };
  // price at most 60 mints (largest balances first; dust and spam usually have tiny or huge counts, both handled by value later)
  const candidates = held.sort((a, b) => b.amount - a.amount).slice(0, 60);
  const priced = await topPools(candidates.map((c) => c.mint));
  const holdings: Holding[] = [];
  for (const c of candidates) {
    const p = priced.get(c.mint);
    if (!p || !(p.pool.priceUsd > 0)) continue;
    const base = { mint: c.mint, symbol: p.symbol, amount: c.amount, valueUsd: c.amount * p.pool.priceUsd, pool: p.pool };
    if (base.valueUsd < 1) continue; // dust
    holdings.push({ ...base, alert: alertFor(base) });
  }
  holdings.sort((a, b) => b.valueUsd - a.valueUsd);
  const top = holdings.slice(0, 15);
  const totalUsd = top.reduce((s, h) => s + h.valueUsd, 0);
  const pools = top.map((h) => h.pool);
  const mood = computeMood(pools, sol);
  const bucket = Math.floor(Date.now() / 600_000); // the same alert repeats at most every 10 minutes
  const short = `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;

  const segments: Segment[] = [];
  const movers = [...top].filter((h) => h.mint !== WSOL).sort((a, b) => Math.abs(b.pool.change.h24) - Math.abs(a.pool.change.h24));
  const m = movers[0];
  segments.push({
    id: `summary-${wallet}`,
    kind: "wallet_summary",
    title: "Tuned to your wallet",
    featuredPool: m?.pool.poolAddress,
    lines: [
      { text: `Tuned to wallet ${short}. ${top.length} tokens on the dial, worth ${fmtUsd(totalUsd)} in total.` },
      ...(m
        ? [{ text: `Biggest mover today is ${m.symbol}, ${fmtPct(m.pool.change.h24)} in 24 hours.`, sources: [{ label: `${m.symbol} pool`, url: m.pool.url }] }]
        : []),
      { text: `I'll stay quiet and only cut in when one of your tokens pumps, dumps, gets hit by sellers, or its liquidity gets thin.` },
    ],
  });
  for (const h of top) {
    if (!h.alert) continue;
    segments.push({
      id: `alert-${h.alert.kind}-${h.mint}-${bucket}`,
      kind: "alert",
      title: h.alert.kind === "pump" ? `${h.symbol} is pumping` : h.alert.kind === "dump" ? `${h.symbol} is dumping` : h.alert.kind === "sellers" ? `Sellers on ${h.symbol}` : `Thin exit on ${h.symbol}`,
      featuredPool: h.pool.poolAddress,
      lines: [{ text: h.alert.text, sources: [{ label: `${h.symbol} pool`, url: h.pool.url }] }],
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    sol,
    pools,
    mood,
    segments,
    dataMode: "live",
    wallet,
    totalUsd,
    holdings: top,
    skipped: held.length - holdings.length,
  };
}
