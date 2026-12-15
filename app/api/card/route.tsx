import { ImageResponse } from "next/og";
import { buildWalletBroadcast } from "@/lib/bags";
import type { WalletBroadcast } from "@/lib/types";

export const runtime = "nodejs";

const BG = "#0a0d1f";
const VIOLET = "#9a8cff";
const MINT = "#5fe3b4";
const ROSE = "#ff5f7e";
const INK = "#eef0ff";
const MUTED = "#8a90b8";

const fmtUsd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const TAG: Record<string, [string, string]> = { pump: ["Pumping", MINT], dump: ["Dumping", ROSE], sellers: ["Sellers", ROSE], thin_liquidity: ["Thin exit", VIOLET] };

function Rings() {
  return (
    <div style={{ position: "absolute", right: -160, top: -10, width: 650, height: 650, display: "flex" }}>
      {[650, 520, 390, 260].map((s, i) => (
        <div
          key={s}
          style={{
            position: "absolute",
            left: (650 - s) / 2,
            top: (650 - s) / 2,
            width: s,
            height: s,
            borderRadius: 9999,
            border: `2px solid ${i % 2 ? MINT : VIOLET}`,
            opacity: 0.18 + i * 0.12,
          }}
        />
      ))}
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ width: 1200, height: 630, display: "flex", flexDirection: "column", background: BG, color: INK, padding: "56px 64px", position: "relative", overflow: "hidden", fontFamily: "sans-serif" }}>
      <Rings />
      <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 700 }}>
        <div style={{ width: 16, height: 16, borderRadius: 9999, background: ROSE }} />
        Trench FM <span style={{ color: MUTED, fontWeight: 400 }}>104.2</span>
      </div>
      {children}
      <div style={{ position: "absolute", left: 64, bottom: 40, display: "flex", fontSize: 22, color: MUTED }}>Data by CoinGecko API</div>
      <div style={{ position: "absolute", right: 64, bottom: 40, display: "flex", fontSize: 22, color: VIOLET }}>trenchfm.hokora.xyz</div>
    </div>
  );
}

function generic() {
  return (
    <Frame>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 110 }}>
        <div style={{ fontSize: 104, fontWeight: 800, lineHeight: 1.02 }}>Your bags,</div>
        <div style={{ fontSize: 104, fontWeight: 800, lineHeight: 1.02, color: VIOLET }}>on air.</div>
        <div style={{ fontSize: 30, color: MUTED, marginTop: 28, maxWidth: 720 }}>Your Solana wallet as live music. It only speaks up when something you hold needs you.</div>
      </div>
    </Frame>
  );
}

function walletCard(wb: WalletBroadcast) {
  const alerts = wb.holdings.filter((h) => h.alert).length;
  const rows = wb.holdings.slice(0, 5);
  return (
    <Frame>
      <div style={{ display: "flex", marginTop: 40, gap: 60 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 420 }}>
          <div style={{ display: "flex", fontSize: 28, color: MUTED }}>Tuned to {short(wb.wallet)}</div>
          <div style={{ fontSize: 112, fontWeight: 800, lineHeight: 1.05 }}>{fmtUsd(wb.totalUsd)}</div>
          <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 6 }}>
            {wb.holdings.length} tokens on the dial, {alerts} {alerts === 1 ? "alert" : "alerts"}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, width: 560, marginTop: 6 }}>
          {rows.map((h) => {
            const tag = h.alert ? TAG[h.alert.kind] : null;
            return (
              <div key={h.mint} style={{ display: "flex", alignItems: "center", fontSize: 30, borderBottom: "1px solid #252a4a", paddingBottom: 10 }}>
                <div style={{ display: "flex", width: 200, fontWeight: 700 }}>{h.symbol.slice(0, 10)}</div>
                <div style={{ display: "flex", width: 130 }}>{fmtUsd(h.valueUsd)}</div>
                <div style={{ display: "flex", width: 110, color: h.pool.change.h1 >= 0 ? MINT : ROSE }}>{fmtPct(h.pool.change.h1)}</div>
                {tag && <div style={{ display: "flex", fontSize: 20, color: tag[1], border: `2px solid ${tag[1]}`, borderRadius: 999, padding: "2px 12px" }}>{tag[0]}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </Frame>
  );
}

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet")?.trim();
  let node = generic();
  if (wallet) {
    try {
      node = walletCard(await buildWalletBroadcast(wallet));
    } catch {
      node = generic();
    }
  }
  return new ImageResponse(node, {
    width: 1200,
    height: 630,
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
  });
}
