// EARTH COMMONS: Phase 11: seed the Earth Network challenges board.
// Idempotent: upserts by slug. Original challenges tied to live platform capabilities.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const CHALLENGES = [
 {
 slug: "atlas-neighborhood-map",
 title: "Map your neighborhood's missing places in OSM",
 description:
 "Use Earth Atlas to fly to your neighborhood, then compare the OSM basemap with what you see on the ground. Pick one missing POI, add it on openstreetmap.org (your OSM account), and record what you added. Real contribution, real license (ODbL share-alike).",
 dept: "atlas",
 difficulty: "L1",
 order: 1,
 },
 {
 slug: "futures-sealevel-your-city",
 title: "Run a sea-level exposure screening for a coastal city",
 description:
 "Open Earth Futures → Sea level, screen a coastal city of your choice at 0.05° and 0.25° windows, and write 3 sentences comparing the results. Note the bathtub-model limits stated in-app.",
 dept: "futures",
 difficulty: "L1",
 order: 2,
 },
 {
 slug: "builder-site-mcda",
 title: "Sketch a site and defend your MCDA weights",
 description:
 "In Earth Builder, sketch a plausible site (e.g. a small industrial plot away from dense settlement), set your own factor weights, and export the report. In the report, justify each weight in one sentence, including a factor you deliberately set to zero.",
 dept: "builder",
 difficulty: "L2",
 order: 3,
 },
 {
 slug: "research-country-compare",
 title: "Compare two countries with Research Notebooks",
 description:
 "Run the country profile notebook for two countries and export both JSONs. State one metric where they differ most and one plausible explanation you can support from the data citations.",
 dept: "research",
 difficulty: "L1",
 order: 4,
 },
 {
 slug: "timemachine-coast-change",
 title: "Watch a coastline change through 20 years of MODIS",
 description:
 "In Earth Time Machine, pick a fast-changing coastline (Indus delta, Nile delta, eastern China), compare 2005 vs the latest date, and save two screenshots. Mark clearly what is satellite observation vs your interpretation.",
 dept: "timemachine",
 difficulty: "L2",
 order: 5,
 },
 {
 slug: "intelligence-grounded-answer",
 title: "Get a fully grounded Intelligence answer",
 description:
 "Ask Earth Intelligence a geography question and drive it until every claim carries a numbered citation and the grounding badge shows. Then ask it a question it CANNOT ground and record how it answers honestly.",
 dept: "intelligence",
 difficulty: "L1",
 order: 6,
 },
];

async function main() {
 for (const c of CHALLENGES) {
 const existing = await db.challenge.findUnique({ where: { slug: c.slug } });
 if (existing) {
 await db.challenge.update({
 where: { slug: c.slug },
 data: { title: c.title, description: c.description, dept: c.dept, difficulty: c.difficulty, order: c.order, active: true },
 });
 } else {
 await db.challenge.create({ data: c });
 }
 console.log(`seeded challenge: ${c.slug}`);
 }
 const n = await db.challenge.count();
 console.log(`challenges in DB: ${n}`);
}

main()
 .catch((e) => { console.error(e); process.exit(1); })
 .finally(() => db.$disconnect());
