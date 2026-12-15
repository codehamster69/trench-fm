import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { buildWalletBroadcast } from "@/lib/bags";

export const maxDuration = 30;

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet")?.trim() || "";
  try {
    new PublicKey(wallet);
  } catch {
    return NextResponse.json({ error: "That isn't a Solana wallet address." }, { status: 400 });
  }
  try {
    const b = await buildWalletBroadcast(wallet);
    return NextResponse.json(b, { headers: { "Cache-Control": "s-maxage=20, stale-while-revalidate=40" } });
  } catch (e) {
    console.error("bags failed:", String((e as Error).message));
    return NextResponse.json({ error: "Couldn't read that wallet right now. Try again in a moment." }, { status: 502 });
  }
}
