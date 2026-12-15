# Trench FM 📻

**Your bags, on air.** Leave it on while you work. Trench FM plays your Solana wallet's tokens as music and only speaks up when something you hold pumps, dumps, gets hit by sellers or runs thin on liquidity.

Built for the **Long Tail hackathon (CoinGecko API × Superteam)**, Consumer Apps track.

- Live app: https://trenchfm.hokora.xyz
- Try it with a sample wallet: https://trenchfm.hokora.xyz/?wallet=5Nh6novqXbs4QWSWqSRWeKADDJyPGQdGyFL2srK2594d

## Why

If you hold long-tail Solana tokens, you either stare at charts all day or you find out about the rug after it happened. Price alerts are noisy and live in yet another app. Trench FM is ambient: you hear your portfolio. Each token you hold has its own voice in the music, its real buys ring high and its sells thud low, and the tempo follows the volume. When something actually needs you, the music ducks and a short voice alert tells you what happened, with a link to the pool.

## How it works

1. **Tune to your wallet.** Paste an address or connect Phantom (read only, no signature). The server reads the wallet's SPL and Token-2022 balances from Solana RPC, prices every mint with CoinGecko's `tokens/multi` endpoint (top pool per token), drops dust and unpriced spam, and keeps your 15 largest positions.
2. **Your bags become the music.** Every 30 s the station refreshes your holdings' pools. Each pool's real 5-minute buys and sells are scheduled as notes; total volume sets the BPM; buy pressure and SOL's 24 h move choose major or minor. The orbit visualizer shows each holding as a dot that ripples when its trades play.
3. **It only speaks when it matters.** Alert rules on live CoinGecko pool data: pump (+8% in 5 m or +25% in 1 h), dump (−8% / −20%), seller pressure (2× more sells than buys in 5 m), thin exit (position ≥ $25 in a pool with < $15K liquidity). Each alert is spoken once (at most every 10 minutes per token), plays a sting, lands in the alerts feed, and links to its pool.
4. **Market station and request line.** With no wallet, Trench FM plays Solana's trending and new pools with a DJ reading data-grounded segments. Anyone can pay 0.001 SOL with a token mint in the memo to put that token on air; the station reads the payment back from its own wallet onchain.

## Pocket radio: it reaches you when you're not looking

- **Alerts on this device:** tap *Alert me on this device*, and every pump, dump, seller-pressure or thin-exit alert also arrives as a system notification (via a service worker), even with the tab in the background. Clicking one opens the CoinGecko pool behind it.
- **Installable:** a web app manifest and service worker let you install Trench FM like an app (desktop, Android, iPhone Home Screen).
- **Share your station:** every wallet gets its own link (`/w/<wallet>`), with a live 1200×630 preview card (`/api/card?wallet=`) rendered from the same CoinGecko data: total, top holdings and alert tags. *Share my station* posts it to X.
- **Media controls:** lock-screen and media-key metadata show the latest alert where the browser supports the Media Session API.

## How CoinGecko API is used

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/tokens/multi/{mints}?include=top_pools` | Wallet mode: price up to 60 holdings in 2 calls, with each token's top pool for notes and alerts |
| `GET /onchain/networks/solana/trending_pools?include=base_token` | The station's main playlist: prices, 5 m / 1 h / 24 h changes, buys, sells, buyers, sellers, volume, liquidity |
| `GET /onchain/networks/solana/new_pools?include=base_token` | Fresh launches segment and new voices in the mix |
| `GET /simple/price?ids=solana&include_24hr_change=true` | Market mood (key of the music) and the SOL readout |
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Request-line segments: price, volume, liquidity, top pool and its age |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Holder count, top-10 concentration, mint and freeze authority (when the plan allows) |

All calls are server-side (Next.js route handlers) with 30–120 s caching, so a Demo key is enough and the key never reaches the browser. "Data by CoinGecko API" is shown on the main screen.

## How Solana is used

- **Payments:** song requests are real SOL transfers to the station wallet, with the requested token mint carried in an SPL Memo instruction.
- **Onchain reads:** the station verifies requests by reading its own wallet's transactions (amount received, memo, payer) straight from Solana RPC. No database: the chain is the request queue.
- **Wallets:** Phantom (`signAndSendTransaction`) on desktop, Solana Pay transfer-request QR for mobile wallets.
- **Wallet reads:** `getParsedTokenAccountsByOwner` (SPL Token and Token-2022) and `getBalance` on mainnet give the holdings that the station plays. Read only: it never asks for a signature.
- **Data:** every pool, price and trade count on air is Solana DEX data (pumpswap, Raydium, Meteora, Orca…).

Default cluster is devnet so anyone can try it for free; set `NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta` to run the request line on mainnet.

## Run it

```bash
npm install
cp .env.example .env.local   # add your CoinGecko key
npm run dev
```

Only `CG_API_KEY` is required. Without a key the station falls back to a clearly labelled fixture snapshot (badge shows `fixture`).

| Variable | Default | Notes |
|---|---|---|
| `CG_API_KEY` | none | CoinGecko API key (never commit it) |
| `CG_API_TIER` | `demo` | `demo` → api.coingecko.com, `pro` → pro-api.coingecko.com |
| `NEXT_PUBLIC_SOLANA_CLUSTER` | `devnet` | `devnet` or `mainnet-beta` |
| `NEXT_PUBLIC_STATION_WALLET` | built-in devnet station | Public key that receives requests |
| `NEXT_PUBLIC_REQUEST_PRICE_SOL` | `0.001` | Price of a request |
| `SOLANA_RPC_URL` | public RPC | Optional custom RPC for the request line |
| `SOLANA_MAINNET_RPC_URL` | public mainnet RPC | Optional RPC for wallet reads (recommended for heavy use) |
| `ANTHROPIC_API_KEY` | none | Optional: polish DJ lines with Claude (numbers kept unchanged) |

## Code map

- `lib/coingecko.ts`: CoinGecko client (demo/pro, cached)
- `lib/normalize.ts`, `lib/mood.ts`: pools → snapshot → musical mood
- `lib/script.ts`: data-grounded DJ script writer
- `lib/solana.ts`, `lib/requestTx.ts`: request line (read and build transactions)
- `app/api/broadcast`, `app/api/bags`, `app/api/requests`, `app/api/demo-request`: route handlers
- `app/api/card`, `app/api/icon`, `app/manifest.ts`, `public/sw.js`, `app/w/[wallet]`: share cards, install and notifications
- `components/MusicEngine.ts`: Tone.js generative engine driven by market events
- `components/DJ.ts`: speech synthesis DJ, segment rotation, request queue jumping

Built from 15 Dec 2026 for the hackathon. Not financial advice.

Data by [CoinGecko API](https://www.coingecko.com/en/api).
