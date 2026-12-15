import { NextResponse } from "next/server";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, sendAndConfirmTransaction } from "@solana/web3.js";
import { getConnection, getCluster, getPriceSol } from "@/lib/solana";
import { buildRequestTransaction } from "@/lib/requestTx";
import { STATION_WALLET } from "@/lib/config";

// Devnet-only "try it without a wallet" request: a devnet test-listener wallet (pre-funded from the
// devnet faucet, or a fresh one that gets an airdrop) sends the same transfer + memo transaction a real listener would.
export const maxDuration = 60;
let last = 0;

export async function POST(req: Request) {
  if (getCluster() !== "devnet") return NextResponse.json({ error: "Test requests only run on devnet." }, { status: 400 });
  if (Date.now() - last < 20_000) return NextResponse.json({ error: "One test request every 20 seconds. Try again shortly." }, { status: 429 });
  let mint = "";
  try {
    mint = String((await req.json()).mint || "").trim();
    new PublicKey(mint);
  } catch {
    return NextResponse.json({ error: "That doesn't look like a Solana token mint." }, { status: 400 });
  }
  last = Date.now();
  try {
    const conn = getConnection();
    // Prefer a pre-funded devnet "test listener" wallet (devnet-only, holds faucet SOL); else try the faucet.
    const secret = process.env.DEMO_LISTENER_SECRET;
    let listener: Keypair;
    if (secret) {
      listener = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
    } else {
      listener = Keypair.generate();
      const airdrop = await conn.requestAirdrop(listener.publicKey, 0.01 * LAMPORTS_PER_SOL);
      const bh = await conn.getLatestBlockhash();
      await conn.confirmTransaction({ signature: airdrop, ...bh }, "confirmed");
    }
    const tx = await buildRequestTransaction(conn, listener.publicKey, new PublicKey(STATION_WALLET), mint, getPriceSol());
    const signature = await sendAndConfirmTransaction(conn, tx, [listener], { commitment: "confirmed" });
    return NextResponse.json({ signature, payer: listener.publicKey.toBase58() });
  } catch (e) {
    console.error("demo request failed:", String((e as Error).message));
    return NextResponse.json({ error: "The devnet faucet is busy right now. Try again in a minute, or pay with Phantom on devnet." }, { status: 503 });
  }
}
