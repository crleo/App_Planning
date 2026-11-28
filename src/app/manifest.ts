import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PlanSport — Entraînement & Planification Endurance",
    short_name: "PlanSport",
    description: "Suivi physiologique, planification structurée et synchronisation Coros locale.",
    start_url: "/",
    display: "standalone",
    background_color: "#2b2e35",
    theme_color: "#2b2e35",
    orientation: "any",
    icons: [
      {
        src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Crect width='512' height='512' rx='112' fill='%230f172a'/%3E%3Cpath d='M120 340L210 160L280 280L392 140' stroke='%2338bdf8' stroke-width='44' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3C/svg%3E",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}