import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PlanSport — Entraînement & Planification Endurance",
    short_name: "PlanSport",
    description: "Suivi physiologique 3 zones, planification structurée et export IA local.",
    start_url: "/",
    display: "standalone",
    background_color: "#10161D",
    theme_color: "#10161D",
    orientation: "any",
    icons: [
      {
        src: "/icons/icon-192.png?v=2",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
