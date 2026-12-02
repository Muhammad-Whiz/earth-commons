/**
 * Learning paths: guided sequences across real EARTH COMMONS courses and
 * departments. Course steps are verified automatically from LessonProgress
 * (all lessons of the referenced course completed); action steps are marked
 * by the student because tool usage inside a department is intentionally
 * open-ended (which region, which cities) and cannot be auto-verified
 * without inventing surveillance-style checks. That trade-off is stated
 * plainly in the UI.
 *
 * Every reference here must exist: course slugs are seeded by
 * scripts/seed-academy.mjs, dept ids match the DeptId union in lib/store.
 */

export interface PathStep {
 kind: 'course' | 'action'
 /** course slug for kind=course */
 slug?: string
 /** department id for kind=action */
 dept?: string
 label: string
 hint: string
}

export interface LearningPath {
 id: string
 title: string
 blurb: string
 steps: PathStep[]
}

export const LEARNING_PATHS: LearningPath[] = [
 {
  id: 'gis-fundamentals-path',
  title: 'GIS Fundamentals',
  blurb: 'From what a map actually argues, through layers and coordinates, to your first real buffer analysis and a map that people can read.',
  steps: [
   { kind: 'course', slug: 'geography-foundations-l1', label: 'Course: What Is Geography?', hint: '3 lessons, places, scale and maps as arguments' },
   { kind: 'course', slug: 'gis-fundamentals-l1', label: 'Course: GIS Fundamentals', hint: 'layers, vector vs raster, attribute tables' },
   { kind: 'course', slug: 'coordinate-systems-l1', label: 'Course: Latitude, Longitude and Datums', hint: 'coordinates, datums, why flat maps lie' },
   { kind: 'action', dept: 'gislab', label: 'GIS LAB: run your first buffer', hint: 'open the Buffer lab, geocode a real place, tune the radius and read the output GeoJSON' },
   { kind: 'course', slug: 'cartographic-design-l1', label: 'Course: Cartographic Design', hint: 'figure and ground, colour schemes, honest attribution' },
  ],
 },
 {
  id: 'remote-sensing-path',
  title: 'From Pixels to Places',
  blurb: 'How satellite imagery becomes information: resolution trade-offs, reading true colour, and what imagery honestly cannot show.',
  steps: [
   { kind: 'course', slug: 'remote-sensing-l1', label: 'Course: Remote Sensing Basics', hint: 'spectral bands, sensors, what a pixel means' },
   { kind: 'course', slug: 'satellite-imagery-reading-l2', label: 'Course: Reading Satellite Imagery', hint: 'resolution triangle, true-colour cues, limits' },
   { kind: 'action', dept: 'timemachine', label: 'Time Machine: watch three days pass', hint: 'step through consecutive days of imagery over one region and note what actually changes' },
   { kind: 'action', dept: 'atlas', label: 'Atlas: read a full Place Intel briefing', hint: 'click any place, open Place Intel, and trace every number back to its source' },
  ],
 },
 {
  id: 'hazards-screening-path',
  title: 'Hazards, Terrain and Site Screening',
  blurb: 'The applied chain: elevation from DEMs, flood screening, and transparent multi-criteria site selection you can defend.',
  steps: [
   { kind: 'course', slug: 'terrain-flood-screening-l3', label: 'Course: Terrain and Flood Screening', hint: 'DEMs, histogram thresholds, honest reporting' },
   { kind: 'course', slug: 'transparent-mcda-l3', label: 'Course: Transparent MCDA', hint: 'factor honesty, normalization, weights and review' },
   { kind: 'action', dept: 'builder', label: 'Builder: complete a full site screening', hint: 'draw a real polygon, run the MCDA, and read the factor weights against the course checklist' },
   { kind: 'action', dept: 'watch', label: 'Earth Watch: scan today for M5+ quakes', hint: 'open the quake feed, filter to M5+, and check how fresh each event really is' },
  ],
 },
 {
  id: 'analysis-data-path',
  title: 'Analysis and Honest Data',
  blurb: 'Spatial analysis you can reproduce, the politics of open data, and building a reading habit on the research shelf.',
  steps: [
   { kind: 'course', slug: 'spatial-analysis-l2', label: 'Course: Spatial Analysis', hint: 'distance methods, reproducibility discipline' },
   { kind: 'course', slug: 'buffers-overlays-influence-l2', label: 'Course: Buffers, Overlays and Influence', hint: 'buffer semantics, overlay ops, edge effects' },
   { kind: 'course', slug: 'political-geography-l1', label: 'Course: Political Geography', hint: 'states, borders, disputed data, the politics of ODbL' },
   { kind: 'action', dept: 'testinglab', label: 'Testing Lab: haversine vs Vincenty', hint: 'compute both for two real cities and compare the metres of difference' },
   { kind: 'action', dept: 'library', label: 'Data Library: start a reading shelf', hint: 'search a topic you care about and save two real papers to your shelf' },
  ],
 },
]

/** Runtime sanity: a course step must carry a slug, an action step a dept. */
export function validatePaths(): string[] {
 const errs: string[] = []
 for (const p of LEARNING_PATHS) {
  if (!p.id || p.steps.length === 0) errs.push(`path ${p.id} is empty`)
  p.steps.forEach((s, i) => {
   if (s.kind === 'course' && !s.slug) errs.push(`path ${p.id} step ${i} course step without slug`)
   if (s.kind === 'action' && !s.dept) errs.push(`path ${p.id} step ${i} action step without dept`)
  })
 }
 return errs
}
