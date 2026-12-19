import type { MetadataRoute } from "next"
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "milog",
    short_name: "milog",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f7fa",
    theme_color: "#316cf5",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  }
}
