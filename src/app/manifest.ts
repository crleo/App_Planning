import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PlanSport — Entraînement & Planification Endurance",
    short_name: "PlanSport",
    description: "Suivi physiologique 3 zones, planification structurée et export IA local.",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#0e5fa8",
    orientation: "any",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
