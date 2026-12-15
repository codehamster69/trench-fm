import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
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
