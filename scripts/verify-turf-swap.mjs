#!/usr/bin/env node
/**
 * Proves the atlas turf swap is math-identical: the per-package functions
 * (@turf/length, @turf/boolean-point-in-polygon) against the old monolith
 * (@turf/turf barrel) on the same inputs, plus the plain GeoJSON feature
 * constructors used to replace turf.point / turf.lineString.
 */
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)

const monolith = require('@turf/turf')
const lengthPkg = require('@turf/length')
const bpipPkg = require('@turf/boolean-point-in-polygon')

// 1. plain feature constructors vs turf.point / turf.lineString
const ptNew = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [13.405, 52.52] },
  properties: null,
}
const ptOld = monolith.point([13.405, 52.52])
const lineNew = {
  type: 'Feature',
  geometry: {
    type: 'LineString',
    coordinates: [
      [13.405, 52.52],
      [2.3522, 48.8566],
      [4.9041, 52.3676],
    ],
  },
  properties: null,
}
const lineOld = monolith.lineString(lineNew.geometry.coordinates)
const sameShape =
  JSON.stringify(ptNew.geometry) === JSON.stringify(ptOld.geometry) &&
  JSON.stringify(lineNew.geometry) === JSON.stringify(lineOld.geometry)
console.log('constructors geometry identical:', sameShape)

// 2. length: per-package vs monolith on the same line feature
const kmNew = lengthPkg.length(lineNew, { units: 'kilometers' })
const kmOld = monolith.length(lineOld, { units: 'kilometers' })
console.log(`length new=${kmNew.toFixed(6)} old=${kmOld.toFixed(6)} identical=${kmNew === kmOld}`)

// 3. booleanPointInPolygon: per-package vs monolith, inside + outside cases
const poly = monolith.polygon([
  [
    [13.0, 52.0],
    [13.0, 52.6],
    [14.0, 52.6],
    [14.0, 52.0],
    [13.0, 52.0],
  ],
])
const insideNew = bpipPkg.default(ptNew, poly)
const insideOld = monolith.booleanPointInPolygon(ptOld, poly)
const farPt = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [100.0, 52.52] },
  properties: null,
}
const outsideNew = bpipPkg.default(farPt, poly)
const outsideOld = monolith.booleanPointInPolygon(
  monolith.point([100.0, 52.52]),
  poly,
)
console.log(`bpip inside new=${insideNew} old=${insideOld} identical=${insideNew === insideOld}`)
console.log(`bpip outside(lon 100) new=${outsideNew} old=${outsideOld} identical=${outsideNew === outsideOld}`)

const allOk =
  sameShape && kmNew === kmOld && insideNew === insideOld && insideOld === true && outsideNew === false
console.log(allOk ? 'EQUIVALENCE PROVEN' : 'MISMATCH - DO NOT SHIP')
process.exit(allOk ? 0 : 1)
