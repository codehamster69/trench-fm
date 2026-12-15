// Shared contract between the data backend (lib/, app/api/) and the radio UI (app/page.tsx, components/).
// Do not change shapes without updating both sides.

/** One DEX pool on Solana, normalized from CoinGecko onchain (GeckoTerminal) data. */
export interface PoolSnapshot {
  poolAddress: string;
  name: string; // e.g. "TWO / SOL"
  baseSymbol: string; // e.g. "TWO"
  baseMint: string; // base token mint address
  dex: string; // e.g. "pumpswap", "raydium"
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number; // reserve_in_usd
  createdAt: string; // ISO
  ageHours: number;
  change: { m5: number; h1: number; h24: number }; // percent
  m5: { buys: number; sells: number; buyers: number; sellers: number; volumeUsd: number };
  h1: { buys: number; sells: number; volumeUsd: number };
  h24VolumeUsd: number;
  source: "trending" | "new" | "wallet";
  /** Public link for listeners to verify the numbers. */
  url: string; // https://www.geckoterminal.com/solana/pools/<address>
}

/** Musical parameters derived from the market. The UI maps these to the synth. */
export interface Mood {
  bpm: number; // 70..150, from aggregate 5m volume
  scale: "major" | "minor"; // minor when SOL 24h change < 0 or sells dominate
  energy: number; // 0..1, overall activity
  buyRatio: number; // 0..1, buys / (buys + sells) across tracked pools in last 5m
  label: string; // human label e.g. "Euphoric", "Nervous", "Bleeding", "Sleepy"
}

/** One line the DJ will speak, plus the evidence behind it. */
export interface ScriptLine {
  text: string; // plain text, spoken by speechSynthesis. Numbers already rounded for speech.
  sources?: { label: string; url: string }[];
}

export interface Segment {
  id: string; // stable for a given content, used to avoid repeats
  kind: "intro" | "top_movers" | "fresh_launches" | "liquidity_warning" | "market_mood" | "request" | "wallet_summary" | "alert";
  title: string; // shown on screen, e.g. "Fresh off the launchpad"
  lines: ScriptLine[];
  featuredPool?: string; // poolAddress the UI should highlight
}

export interface Broadcast {
  generatedAt: string; // ISO
  sol: { priceUsd: number; change24h: number };
  pools: PoolSnapshot[]; // trending first, then new
  mood: Mood;
  segments: Segment[]; // a rotation of 3-5 segments built from this snapshot
  dataMode: "live" | "fixture"; // fixture when no API key is configured or the API fails
}

/** A paid song request read from the station wallet on Solana. */
export interface SongRequest {
  signature: string;
  payer: string;
  mint: string; // token mint from the memo
  amountSol: number;
  at: string; // ISO block time
  cluster: "devnet" | "mainnet-beta";
  explorerUrl: string; // https://explorer.solana.com/tx/<sig>?cluster=devnet
  status: "ok" | "invalid_memo" | "token_not_found";
  segment?: Segment; // kind "request", present when status is ok
}

export interface RequestsResponse {
  station: string | null; // station wallet public key, null if not configured
  cluster: "devnet" | "mainnet-beta";
  priceSol: number;
  requests: SongRequest[]; // newest first, max 10
}

/** One token the tuned-in wallet holds, valued with its top pool. */
export interface Holding {
  mint: string;
  symbol: string;
  amount: number;
  valueUsd: number;
  pool: PoolSnapshot;
  alert?: { kind: "pump" | "dump" | "sellers" | "thin_liquidity"; text: string };
}

/** /api/bags response: a Broadcast built from the wallet's holdings. */
export interface WalletBroadcast extends Broadcast {
  wallet: string;
  totalUsd: number;
  holdings: Holding[];
  skipped: number; // tokens held that had no priced pool (dust, NFTs, dead tokens)
}
