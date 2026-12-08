import type { MetadataRoute } from "next";

/** PWA app manifest (offline shell v1).
 *  Advertises exactly what exists: no fake screenshots, no shortcuts, and no
 *  maskable purpose claim because the icons were not designed with maskable
 *  safe zones. Icon files are real PNGs generated from the app logo. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EARTH COMMONS: Geography for Humanity",
    short_name: "Earth Commons",
    description:
      "A free web GIS platform for students and professionals: global atlas with live satellite and rain radar, 3D globe, time machine, place intelligence, geo news, GIS lab, thesis hub, notes, academy and community.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0b0f0b",
    theme_color: "#0b0f0b",
    categories: ["education", "maps", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
