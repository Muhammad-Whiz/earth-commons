'use client'

import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef } from 'react'
import * as turf from '@turf/turf'
import { useUI, type BasemapId } from '@/lib/store'

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best'

function yesterdayUTC(): string {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10)
}

const OSM_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const GIBS_ATTR =
  'Imagery courtesy <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA EOSDIS GIBS</a>'
const MAPTILER_ATTR =
  '&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">MapTiler</a> &copy; OpenStreetMap contributors'

function buildStyle(basemap: BasemapId) {
  const maptilerKey = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? ''
  return {
    version: 8 as const,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources: {
      osm: {
        type: 'raster' as const,
        tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: OSM_ATTR,
      },
      maptiler_streets: {
        type: 'raster' as const,
        tiles: [
          `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${maptilerKey}`,
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: MAPTILER_ATTR,
      },
      maptiler_satellite: {
        type: 'raster' as const,
        tiles: [
          `https://api.maptiler.com/maps/satellite-v2/{z}/{x}/{y}.jpg?key=${maptilerKey}`,
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: MAPTILER_ATTR,
      },
      gibs_bluemarble: {
        type: 'raster' as const,
        tiles: [
          '/api/tiles/gibs?layer=blue_marble&z={z}&x={x}&y={y}',
        ],
        tileSize: 256,
        maxzoom: 8,
        attribution: GIBS_ATTR,
      },
      gibs_viirs: {
        type: 'raster' as const,
        tiles: [
          '/api/tiles/gibs?layer=viirs_noaa20&date=' + yesterdayUTC() + '&z={z}&x={x}&y={y}',
        ],
        tileSize: 256,
        maxzoom: 9,
        attribution: GIBS_ATTR + ' (VIIRS NOAA-20, ' + yesterdayUTC() + ')',
      },
      ne_countries: {
        type: 'geojson' as const,
        data: '/data/ne_110m_countries.geojson',
      },
      ne_places: {
        type: 'geojson' as const,
        data: '/data/ne_110m_populated_places.geojson',
      },
      measure_points: { type: 'geojson' as const, data: turf.featureCollection([]) },
      measure_line: { type: 'geojson' as const, data: turf.featureCollection([]) },
    },
    layers: [
      { id: 'bg-osm', type: 'raster' as const, source: 'osm' },
      {
        id: 'bg-maptiler_streets',
        type: 'raster' as const,
        source: 'maptiler_streets',
        layout: { visibility: 'none' as const },
      },
      {
        id: 'bg-maptiler_satellite',
        type: 'raster' as const,
        source: 'maptiler_satellite',
        layout: { visibility: 'none' as const },
      },
      {
        id: 'bg-gibs_bluemarble',
        type: 'raster' as const,
        source: 'gibs_bluemarble',
        layout: { visibility: 'none' as const },
      },
      {
        id: 'bg-gibs_viirs',
        type: 'raster' as const,
        source: 'gibs_viirs',
        layout: { visibility: 'none' as const },
      },
      {
        id: 'ne-countries-fill',
        type: 'fill' as const,
        source: 'ne_countries',
        paint: {
          'fill-color': '#3f7d4e',
          'fill-opacity': 0.08,
        },
      },
      {
        id: 'ne-countries-line',
        type: 'line' as const,
        source: 'ne_countries',
        paint: {
          'line-color': '#2f5e3c',
          'line-width': 1,
          'line-opacity': 0.7,
        },
      },
      {
        id: 'ne-places-dot',
        type: 'circle' as const,
        source: 'ne_places',
        paint: {
          'circle-radius': 4,
          'circle-color': '#b4632c',
          'circle-stroke-width': 1,
          'circle-stroke-color': '#ffffff',
        },
      },
      {
        id: 'measure-line-layer',
        type: 'line' as const,
        source: 'measure_line',
        paint: {
          'line-color': '#c2410c',
          'line-width': 2.5,
        },
      },
      {
        id: 'measure-point-layer',
        type: 'circle' as const,
        source: 'measure_points',
        paint: {
          'circle-radius': 5,
          'circle-color': '#c2410c',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      },
    ],
  }
}

type MapLike = {
  remove: () => void
  on: (ev: string, fn: (e: unknown) => void) => void
  getLayer: (id: string) => unknown
  setLayoutProperty: (id: string, prop: string, val: unknown) => void
  getSource: (id: string) => { setData: (d: unknown) => void } | undefined
  getCanvas: () => { style: { cursor: string } }
  flyTo: (opts: { center: [number, number]; zoom: number }) => void
  addControl: (control: unknown, position?: string) => void
  getCenter: () => { lng: number; lat: number }
  getZoom: () => number
}

export default function MapCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLike | null>(null)
  const basemap = useUI((s) => s.basemap)
  const showCountries = useUI((s) => s.showCountries)
  const showPlaces = useUI((s) => s.showPlaces)
  const measureMode = useUI((s) => s.measureMode)
  const measurePoints = useUI((s) => s.measurePoints)
  const addMeasurePoint = useUI((s) => s.addMeasurePoint)
  const setMapReady = useUI((s) => s.setMapReady)
  const mapReady = useUI((s) => s.mapReady)

  // init map once
  useEffect(() => {
    let cancelled = false
    let map: MapLike | null = null
    ;(async () => {
      const mod = await import('maplibre-gl')
      const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod
      maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')
      const MLMap = maplibregl.Map
      const MLNavigation = maplibregl.NavigationControl
      const MLGeolocate = maplibregl.GeolocateControl
      const MLScale = maplibregl.ScaleControl
      if (cancelled || !containerRef.current) return
      map = new MLMap({
        container: containerRef.current,
        style: buildStyle(useUI.getState().basemap),
        center: [67.0, 25.5],
        zoom: 2.4,
        attributionControl: { compact: true },
      }) as unknown as MapLike
      mapRef.current = map
      map.addControl(new MLNavigation({ showCompass: false }), 'top-right')
      map.addControl(
        new MLGeolocate({ positionOptions: { enableHighAccuracy: true } }),
        'top-right'
      )
      map.addControl(new MLScale({ unit: 'metric' }), 'bottom-left')
      map.on('load', () => {
        useUI.getState().setMapReady(true)
      })
      map.on('moveend', () => {
        const c = map!.getCenter()
        useUI.getState().setMapCenter({ lng: c.lng, lat: c.lat, zoom: map!.getZoom() })
      })
      map.on('click', (e: unknown) => {
        const ev = e as { lngLat: { lng: number; lat: number } }
        const ui = useUI.getState()
        if (ui.measureMode) {
          ui.addMeasurePoint([ev.lngLat.lng, ev.lngLat.lat])
        } else {
          ui.setIdentified({ lng: ev.lngLat.lng, lat: ev.lngLat.lat, loading: true })
        }
      })
    })()
    return () => {
      cancelled = true
      if (map) map.remove()
      setMapReady(false)
    }
  }, [])

  // basemap switch
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const ids: BasemapId[] = ['osm', 'maptiler_streets', 'maptiler_satellite', 'gibs_bluemarble', 'gibs_viirs']
    for (const id of ids) {
      const layerId = `bg-${id}`
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', id === basemap ? 'visible' : 'none')
      }
    }
  }, [basemap])

  // overlay toggles
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (map.getLayer('ne-countries-fill')) {
      const v = showCountries ? 'visible' : 'none'
      map.setLayoutProperty('ne-countries-fill', 'visibility', v)
      map.setLayoutProperty('ne-countries-line', 'visibility', v)
    }
    if (map.getLayer('ne-places-dot')) {
      map.setLayoutProperty('ne-places-dot', 'visibility', showPlaces ? 'visible' : 'none')
    }
  }, [showCountries, showPlaces])

  // measure render
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const ptsSrc = map.getSource('measure_points')
    const lineSrc = map.getSource('measure_line')
    if (!ptsSrc || !lineSrc) return
    ptsSrc.setData(turf.featureCollection(measurePoints.map((p) => turf.point(p))))
    lineSrc.setData(
      measurePoints.length >= 2
        ? turf.featureCollection([turf.lineString(measurePoints)])
        : turf.featureCollection([])
    )
  }, [measurePoints])

  // cursor for measure mode
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.getCanvas().style.cursor = measureMode ? 'crosshair' : ''
  }, [measureMode])

  // external flyTo events (search results)
  useEffect(() => {
    const handler = (e: Event) => {
      const map = mapRef.current
      if (!map) return
      const d = (e as CustomEvent).detail as { lng: number; lat: number; zoom?: number }
      map.flyTo({ center: [d.lng, d.lat], zoom: d.zoom ?? 6 })
    }
    window.addEventListener('ec:flyto', handler)
    return () => window.removeEventListener('ec:flyto', handler)
  }, [])

  // cross-department fly-to (Earth Intelligence "view on map", saved places)
  useEffect(() => {
    const pending = useUI.getState().pendingFlyTo
    if (!pending) return
    const map = mapRef.current
    if (!map) return
    map.flyTo({ center: [pending.lng, pending.lat], zoom: pending.zoom ?? 6 })
    useUI.getState().clearPendingFlyTo()
  }, [mapReady])

  return (
    <div
      ref={containerRef}
      className="maplibregl-map-root"
      style={{ position: 'absolute', inset: 0 }}
      aria-label="Interactive world map"
    />
  )
}
