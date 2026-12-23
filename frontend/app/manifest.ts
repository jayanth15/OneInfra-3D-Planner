import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OneInfra — Architecture Studio",
    short_name: "OneInfra",
    description: "Review architect's drawings in 2D and 3D and share validated, view-only plans.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f3eb",
    theme_color: "#173f36",
    icons: [
      { src: "/brand/oneinfra-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/oneinfra-512.png", sizes: "512x512", type: "image/png" },
    ],
  }
}
