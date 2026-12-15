import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trench FM — the Solana long tail, live on air",
  description:
    "A 24/7 AI radio station for Solana long-tail tokens. Generative music driven by live CoinGecko onchain data, an AI DJ, and a pay-SOL request line.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#000000" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
