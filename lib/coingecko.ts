// Tiny CoinGecko onchain client. Keys only from process.env, never logged.

export type Json = any;

function base(): string {
  return process.env.CG_API_TIER === "pro"
    ? "https://pro-api.coingecko.com/api/v3"
    : "https://api.coingecko.com/api/v3";
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { accept: "application/json" };
  const key = process.env.CG_API_KEY;
  if (key) h[process.env.CG_API_TIER === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
  return h;
}

export async function cgFetch(path: string, revalidate = 30): Promise<Json> {
  return cg(path, revalidate);
}

async function cg(path: string, revalidate = 30): Promise<Json> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(base() + path, {
      headers: headers(),
      signal: ctrl.signal,
      next: { revalidate },
    } as RequestInit);
    if (!res.ok) throw new Error(`CoinGecko ${res.status} for ${path.split("?")[0]}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export const getTrendingPools = () =>
  cg("/onchain/networks/solana/trending_pools?include=base_token&page=1");
export const getNewPools = () =>
  cg("/onchain/networks/solana/new_pools?include=base_token&page=1");
export const getSolPrice = (): Promise<{ solana: { usd: number; usd_24h_change: number } }> =>
  cg("/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true");
export const getTokenWithTopPool = (mint: string) =>
  cg(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`, 120);

export async function getTokenInfo(mint: string): Promise<Json | null> {
  try {
    return await cg(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`, 120);
  } catch {
    return null;
  }
}
