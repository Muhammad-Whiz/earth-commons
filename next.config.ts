import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Pin the Turbopack workspace root: this repo is usually cloned next to
  // another project that also ships a bun.lock, and Turbopack's multi-lockfile
  // inference then picks the PARENT directory as root, which breaks route
  // resolution in dev (every path 404s) and pushes CSS package resolution
  // into the parent too ("Can't resolve 'tailwindcss'"). Neither __dirname nor
  // process.cwd() can be used: Next chdirs to its inferred root BEFORE the
  // config is evaluated, so both silently evaluate to the wrong parent. The
  // sandbox therefore sets EARTH_TURBOPACK_ROOT in its gitignored .env (bun
  // loads it before spawning next); Vercel builds have no lockfile conflict,
  // so there the fallback is already correct.
  turbopack: {
    root: process.env.EARTH_TURBOPACK_ROOT || process.cwd(),
  },
  // GIS LAB (Phase 5): keep turf.js out of the server bundle. The bundled build
  // breaks CJS default-exports (rbush via concaveman: "RBush is not a
  // constructor"); native require of the turf CJS barrel resolves cleanly.
  // sql.js (GeoPackage upload): WASM binary must be read from disk at runtime
  // via node resolution, never bundled. node-file-trace cannot follow the
  // runtime-assembled fs path, so ship the wasm explicitly for the datasets API.
  serverExternalPackages: ["@turf/turf", "sql.js"],
  outputFileTracingIncludes: {
    "/api/datasets": ["./node_modules/sql.js/dist/sql-wasm.wasm"],
  },
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // Phase 12 security baseline (build plan §8): pragmatic CSP for v1.
  // Tiles/glyphs come from specific public hosts; Next.js + Cesium need
  // unsafe-eval/unsafe-inline in this stage — tightening with nonces is a
  // documented Phase-12 deploy step (see EARTH-COMMONS-DEPLOY-CHECKLIST.md).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://gibs.earthdata.nasa.gov https://api.maptiler.com https://*.s3.amazonaws.com https://tiles.maps.eox.at https://tilecache.rainviewer.com https://*.tile.opentopomap.org https://*.arcgis.com https://arcgis.com https://server.arcgisonline.com https://elevation3d.arcgis.com https://*.basemaps.cartocdn.com https://maps.wikimedia.org https://tiles.openinframap.org https://*.tiles.openrailwaymap.org https://tiles.openseamap.org https://tile.openweathermap.org https://firms.modaps.eosdis.nasa.gov https://tiles.stadiamaps.com https://maps.geoapify.com https://api.tomtom.com https://*.api.tomtom.com https://tile-cyclosm.openstreetmap.fr https://images.mapillary.com https://*.fbcdn.net",
              "font-src 'self' https://demotiles.maplibre.org",
              "connect-src 'self' blob: https://demotiles.maplibre.org https://*.tile.openstreetmap.org https://gibs.earthdata.nasa.gov https://api.maptiler.com https://*.s3.amazonaws.com https://archive-api.open-meteo.com https://api.worldbank.org https://nominatim.openstreetmap.org https://*.mapwarper.net https://tilecache.rainviewer.com https://*.tile.opentopomap.org https://*.arcgis.com https://arcgis.com https://server.arcgisonline.com https://elevation3d.arcgis.com https://*.basemaps.cartocdn.com https://maps.wikimedia.org https://tiles.openinframap.org https://*.tiles.openrailwaymap.org https://tiles.openseamap.org https://tile.openweathermap.org https://firms.modaps.eosdis.nasa.gov https://tiles.stadiamaps.com https://maps.geoapify.com https://api.tomtom.com https://*.api.tomtom.com https://tile-cyclosm.openstreetmap.fr https://graph.mapillary.com",
              "worker-src 'self' blob:",
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
            ].join("; "),
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
