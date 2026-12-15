import type { Metadata } from "next";
import Station from "@/components/Station";

const short = (a: string) => (a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-3)}` : a);

export async function generateMetadata({ params }: { params: Promise<{ wallet: string }> }): Promise<Metadata> {
  const { wallet } = await params;
  const title = `${short(wallet)} on Trench FM`;
  const description = "This wallet's Solana bags, played as live music. Alerts only when something pumps, dumps or gets thin.";
  const image = `/api/card?wallet=${encodeURIComponent(wallet)}`;
  return {
    title,
    description,
    openGraph: { title, description, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function WalletPage({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  return <Station initialWallet={decodeURIComponent(wallet)} />;
}
