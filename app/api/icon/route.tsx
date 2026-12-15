import { ImageResponse } from "next/og";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const size = Math.min(1024, Math.max(32, Number(new URL(req.url).searchParams.get("size")) || 512));
  const u = size / 512;
  return new ImageResponse(
    (
      <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0d1f", position: "relative" }}>
        {[400, 300, 200].map((s, i) => (
          <div key={s} style={{ position: "absolute", width: s * u, height: s * u, borderRadius: 9999, border: `${10 * u}px solid ${i === 1 ? "#5fe3b4" : "#9a8cff"}`, opacity: 0.55 + i * 0.2 }} />
        ))}
        <div style={{ width: 70 * u, height: 70 * u, borderRadius: 9999, background: "#ff5f7e" }} />
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" } },
  );
}
