// Minimal ambient types for shpjs (the package ships no .d.ts). Only the
// surface the dataset parser uses: the default getShapefile function that
// takes a Buffer/ArrayBuffer zip and returns a FeatureCollection, or an array
// of them when the zip holds several .shp layers.
declare module 'shpjs' {
 interface ShpjsFeatureCollection {
   type: 'FeatureCollection'
   features: unknown[]
 }
 export interface ShpjsApi {
   (input: Buffer | ArrayBuffer | Uint8Array): Promise<ShpjsFeatureCollection | ShpjsFeatureCollection[]>
 }
 const shp: ShpjsApi
 export default shp
}
