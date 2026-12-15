// Client-safe helpers (no server-only imports).
import { Connection, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export async function buildRequestTransaction(
  connection: Connection,
  payer: PublicKey,
  station: PublicKey,
  mint: string,
  priceSol: number,
): Promise<Transaction> {
  const tx = new Transaction();
  tx.add(
    SystemProgram.transfer({ fromPubkey: payer, toPubkey: station, lamports: Math.round(priceSol * 1e9) }),
    new TransactionInstruction({
      programId: MEMO_PROGRAM_ID,
      keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
      data: Buffer.from(mint, "utf8"),
    }),
  );
  const { blockhash } = await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;
  tx.feePayer = payer;
  return tx;
}

export function buildSolanaPayUrl(station: PublicKey | string, priceSol: number, mint: string): string {
  const short = `${mint.slice(0, 4)}…${mint.slice(-4)}`;
  return `solana:${station.toString()}?amount=${priceSol}&memo=${encodeURIComponent(mint)}&label=Trench%20FM&message=${encodeURIComponent("Request " + short)}`;
}
