import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Trench FM",
    short_name: "Trench FM",
    description: "Your Solana bags, on air. Alerts when something you hold needs you.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0d1f",
    theme_color: "#0a0d1f",
    icons: [
      { src: "/api/icon?size=192", sizes: "192x192", type: "image/png" },
      { src: "/api/icon?size=512", sizes: "512x512", type: "image/png" },
      { src: "/api/icon?size=512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
