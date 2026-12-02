// Copies the CesiumJS static build into public/cesium (served as-is by Next).
// Runs on postinstall, the ~40MB vendored output is gitignored; Vercel regenerates
// it on install. CESIUM_BASE_URL=/cesium is set in the 3D view component.
import { cpSync, existsSync, rmSync } from "node:fs";

const SRC = "node_modules/cesium/Build/Cesium";
const DST = "public/cesium";

if (!existsSync(SRC)) {
 console.error("cesium build output missing, run: bun add cesium");
 process.exit(1);
}
if (existsSync(DST)) rmSync(DST, { recursive: true, force: true });
cpSync(SRC, DST, { recursive: true });
console.log("copied cesium static build ->", DST);
