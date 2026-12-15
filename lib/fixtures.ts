// Plausible fixture data in the raw CoinGecko onchain shape. Used when live data is unavailable.

type Spec = {
  sym: string; tok: string; dex: string; ageH: number; price: string; fdv: number; liq: number;
  ch: [number, number, number]; // m5, h1, h24
  tr: [number, number, number, number]; // m5 buys, sells, buyers, sellers
  v: [number, number, number]; // m5, h1, h24 volume
};

const b58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function addr(seed: string, suffix = ""): string {
  let h = 2166136261, out = "";
  for (let i = 0; i < 44 - suffix.length; i++) {
    h = Math.imul(h ^ (seed.charCodeAt(i % seed.length) + i), 16777619) >>> 0;
    out += b58[h % b58.length];
  }
  return out + suffix;
}

function build(specs: Spec[]) {
  const data: any[] = [], included: any[] = [];
  const now = Date.now();
  for (const s of specs) {
    const pool = addr("pool" + s.sym), mint = addr("mint" + s.sym, "pump");
    const t = (b: number, se: number, bu: number, sl: number) => ({ buys: b, sells: se, buyers: bu, sellers: sl, unique_traders: bu + sl });
    data.push({
      id: "solana_" + pool,
      type: "pool",
      attributes: {
        base_token_price_usd: s.price,
        address: pool,
        name: `${s.sym} / SOL`,
        pool_created_at: new Date(now - s.ageH * 3600000).toISOString(),
        fdv_usd: String(s.fdv),
        market_cap_usd: s.ageH < 6 ? null : String(s.fdv),
        price_change_percentage: { m5: String(s.ch[0]), m15: String(s.ch[0]), m30: String(s.ch[1] / 2), h1: String(s.ch[1]), h6: String(s.ch[1]), h24: String(s.ch[2]) },
        transactions: { m5: t(...s.tr), h1: t(s.tr[0] * 9, s.tr[1] * 9, s.tr[2] * 6, s.tr[3] * 6), h24: t(s.tr[0] * 90, s.tr[1] * 90, s.tr[2] * 40, s.tr[3] * 40) },
        volume_usd: { m5: String(s.v[0]), m15: String(s.v[0] * 3), m30: String(s.v[0] * 6), h1: String(s.v[1]), h6: String(s.v[1] * 4), h24: String(s.v[2]) },
        reserve_in_usd: String(s.liq),
      },
      relationships: {
        base_token: { data: { id: "solana_" + mint, type: "token" } },
        quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112", type: "token" } },
        dex: { data: { id: s.dex, type: "dex" } },
      },
    });
    included.push({ id: "solana_" + mint, type: "token", attributes: { address: mint, name: s.sym, symbol: s.sym, image_url: null, coingecko_coin_id: null } });
  }
  return { data, included };
}

export function fixtureTrending() {
  return build([
    { sym: "TWO", tok: "", dex: "pumpswap", ageH: 30, price: "0.0056", fdv: 5424427, liq: 212062, ch: [1.7, -3.9, 95.8], tr: [57, 66, 40, 51], v: [6877, 150346, 2596641] },
    { sym: "FROGGO", tok: "", dex: "raydium", ageH: 70, price: "0.0231", fdv: 23100000, liq: 1450000, ch: [0.4, 12.6, 41.2], tr: [120, 98, 77, 70], v: [31200, 612000, 9800000] },
    { sym: "NOODLE", tok: "", dex: "meteora", ageH: 200, price: "0.00041", fdv: 410000, liq: 38200, ch: [-2.1, 8.4, 22.5], tr: [34, 41, 25, 30], v: [2100, 48000, 390000] },
    { sym: "HODLCAT", tok: "", dex: "pumpswap", ageH: 12, price: "0.00178", fdv: 1780000, liq: 96500, ch: [3.3, 27.9, 310.2], tr: [88, 52, 61, 40], v: [9800, 205000, 3100000] },
    { sym: "BONKERS", tok: "", dex: "raydium", ageH: 500, price: "0.0000092", fdv: 920000, liq: 120400, ch: [-0.8, -6.2, -14.1], tr: [40, 71, 28, 49], v: [3500, 88000, 1200000] },
    { sym: "MOONPIG", tok: "", dex: "pumpswap", ageH: 8, price: "0.00033", fdv: 330000, liq: 12800, ch: [6.9, 54.3, 780.5], tr: [150, 90, 102, 66], v: [14300, 390000, 2700000] },
    { sym: "DEGENT", tok: "", dex: "meteora", ageH: 140, price: "0.0114", fdv: 11400000, liq: 540000, ch: [0.1, 2.2, 5.9], tr: [22, 20, 15, 14], v: [1600, 31000, 410000] },
    { sym: "PEPETRON", tok: "", dex: "raydium", ageH: 90, price: "0.00087", fdv: 870000, liq: 61000, ch: [-4.4, -11.8, -33.6], tr: [28, 77, 19, 55], v: [2600, 59000, 640000] },
  ]);
}

export function fixtureNew() {
  return build([
    { sym: "FRESHLY", tok: "", dex: "pumpswap", ageH: 0.4, price: "0.000021", fdv: 21000, liq: 9200, ch: [12.5, 12.5, 12.5], tr: [30, 12, 20, 9], v: [2400, 6100, 6100] },
    { sym: "LUNCHBOX", tok: "", dex: "pumpswap", ageH: 1.6, price: "0.000074", fdv: 74000, liq: 17900, ch: [-1.2, 33.4, 33.4], tr: [18, 22, 13, 16], v: [1400, 18000, 18000] },
    { sym: "GLITCH", tok: "", dex: "meteora", ageH: 3.2, price: "0.00019", fdv: 190000, liq: 28700, ch: [2.8, -7.5, -7.5], tr: [25, 30, 19, 21], v: [2000, 24000, 24000] },
  ]);
}

export const fixtureSol = { solana: { usd: 148.32, usd_24h_change: 1.84 } };
