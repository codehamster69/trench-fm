# Trench FM 📻

**Solana's long tail, live on air.** Trench FM is a 24/7 radio station in your browser. The music is generated from live CoinGecko onchain data for Solana DEX pools, an AI DJ reads data-grounded segments with a source link for every number, and anyone can pay 0.001 SOL with a token mint in the memo to put that token on air.

Built for the **Long Tail hackathon (CoinGecko API × Superteam)**, Analytics, Data & Media track.

- Live app: https://trenchfm.hokora.xyz
- Demo mode (title cards, short gaps, auto-scroll): add `?demo=1` to the URL


## Why

The long tail moves too fast to watch: hundreds of fresh pools, trending tokens rotating by the hour. Dashboards need your eyes. A radio station only needs your ears. Leave Trench FM on while you work and you *hear* the trenches: the beat speeds up when volume floods in, the key turns minor when sellers take over, a specific token's "voice" keeps chiming when it's being bought. When something matters, the DJ tells you, with receipts.

## How it works

1. **The music is the market.** Every 30 s the server pulls Solana trending pools and new pools. Each pool gets a stable pitch (hash of its address). Its real 5-minute buys are scheduled as bright high plucks and its sells as low muted notes, at the rate they actually happened. Total 5-minute volume sets the BPM (70–150). Buy pressure and SOL's 24 h change choose major vs minor. Activity opens the filter and thickens the hats.
2. **A DJ that cites its sources.** Between tracks the DJ voices short segments built only from the snapshot: top movers that have real liquidity, fresh launches (age, liquidity, buyers vs sellers), market mood, and "thin ice" warnings when 24 h volume dwarfs liquidity. Every caption line has a `verify` link to its pool. A deterministic script writer means no number is ever invented (an optional LLM polish keeps every number unchanged).
3. **The request line runs on Solana.** A listener pastes a token mint and pays 0.001 SOL via Phantom (transfer + SPL Memo instruction) or a Solana Pay QR. The server reads the station wallet with `getSignaturesForAddress` + `getParsedTransactions`, verifies the amount, takes the mint from the memo, looks the token up on CoinGecko and the DJ cuts the music for a live segment with a shout-out to the payer. On devnet there is also a "No wallet? Free devnet test" button that funds a throwaway wallet from the devnet faucet and sends the same transaction.

## How CoinGecko API is used

| Endpoint | Used for |
|---|---|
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
| `SOLANA_RPC_URL` | public RPC | Optional custom RPC |
| `ANTHROPIC_API_KEY` | none | Optional: polish DJ lines with Claude (numbers kept unchanged) |

## Code map

- `lib/coingecko.ts`: CoinGecko client (demo/pro, cached)
- `lib/normalize.ts`, `lib/mood.ts`: pools → snapshot → musical mood
- `lib/script.ts`: data-grounded DJ script writer
- `lib/solana.ts`, `lib/requestTx.ts`: request line (read and build transactions)
- `app/api/broadcast`, `app/api/requests`, `app/api/demo-request`: route handlers
- `components/MusicEngine.ts`: Tone.js generative engine driven by market events
- `components/DJ.ts`: speech synthesis DJ, segment rotation, request queue jumping

Built from 15 Dec 2026 for the hackathon. Not financial advice.

Data by [CoinGecko API](https://www.coingecko.com/en/api).
