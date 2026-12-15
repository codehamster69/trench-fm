import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://trenchfm.hokora.xyz"),
  appleWebApp: { capable: true, title: "Trench FM", statusBarStyle: "black-translucent" },
  icons: { icon: "/api/icon?size=64", apple: "/api/icon?size=180" },
  openGraph: { images: [{ url: "/api/card", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/api/card"] },
  title: "Trench FM — your bags, on air",
  description:
    "Leave it on while you work. Trench FM plays your Solana wallet's tokens as music and only speaks up when something you hold pumps, dumps, gets hit by sellers or its liquidity gets thin. Powered by live CoinGecko onchain data.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a0d1f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
