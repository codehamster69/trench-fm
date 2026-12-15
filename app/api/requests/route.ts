import { NextResponse } from "next/server";
import { fetchRequests } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET() {
  const body = await fetchRequests();
  return NextResponse.json(body, { headers: { "Cache-Control": "s-maxage=15, stale-while-revalidate=30" } });
}
