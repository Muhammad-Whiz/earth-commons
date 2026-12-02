'use client';

// MAPY: the map and the globe, side by side, two independent engines, one shared context.
// Left: MapLibre 2D with one-click geography presets. Right: Cesium 3D globe with
// famous-geography pins. Optional bidirectional camera sync.
// Honest limits: Cesium runs keyless on OSM imagery with ellipsoid terrain until the
// ion token returns; preset data comes from Natural Earth (public domain), the
// tectonic plates dataset (PB2002), NASA GIBS, AWS terrarium DEM, RainViewer and USGS.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MaplibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Map as MapIcon, Globe2, Link2, Link2Off, Mountain, Flame, CloudSun, Users, Layers3, Satellite, Radio, MountainSnow, Waves } from 'lucide-react';
import { useUI } from '@/lib/store';
import { initCesiumGlobe } from '@/lib/cesium-globe';

const OSM_ATTR = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> (ODbL) | Natural Earth (public domain) | NASA GIBS | RainViewer | USGS | PB2002 plates | Globe imagery: Esri, Maxar | Globe terrain: Esri, USGS';

type CesiumGlobal = typeof import('cesium');
declare global {
  interface Window {
    CESIUM_BASE_URL?: string;
    Cesium?: CesiumGlobal;
  }
}

function yesterdayUTC(): string {
  const d = new Date(Date.now() - 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

// Famous geography pins for the globe (elevations/depths are published reference values).
const FAMOUS_PLACES: { name: string; lon: number; lat: number; heightM: number; kind: 'peak' | 'deep' | 'feature'; fact: string }[] = [
  { name: 'Mount Everest', lon: 86.925, lat: 27.9881, heightM: 8849, kind: 'peak', fact: 'Highest point above sea level (8,849 m, 2020 survey).' },
  { name: 'K2', lon: 76.5133, lat: 35.8808, heightM: 8611, kind: 'peak', fact: 'Second highest mountain (8,611 m).' },
  { name: 'Aconcagua', lon: -70.0112, lat: -32.6532, heightM: 6961, kind: 'peak', fact: 'Highest peak of the Andes and the Southern Hemisphere (6,961 m).' },
  { name: 'Kilimanjaro', lon: 37.3556, lat: -3.0674, heightM: 5895, kind: 'peak', fact: 'Highest point of Africa (5,895 m), a stratovolcano.' },
  { name: 'Denali', lon: -151.007, lat: 63.0692, heightM: 6190, kind: 'peak', fact: 'Highest peak of North America (6,190 m).' },
  { name: 'Mount Fuji', lon: 138.7274, lat: 35.3606, heightM: 3776, kind: 'peak', fact: 'Iconic Japanese stratovolcano (3,776 m).' },
  { name: 'Mariana Trench (Challenger Deep)', lon: 142.2, lat: 11.35, heightM: -10935, kind: 'deep', fact: 'Deepest known point of the ocean (about 10,935 m).' },
  { name: 'Dead Sea shore', lon: 35.5, lat: 31.5, heightM: -430, kind: 'deep', fact: 'Lowest land surface on Earth (about 430 m below sea level).' },
  { name: 'Sahara (central)', lon: 10, lat: 23, heightM: 0, kind: 'feature', fact: 'Largest hot desert, about 9.2 million km2.' },
  { name: 'Great Barrier Reef', lon: 147.7, lat: -18.3, heightM: 0, kind: 'feature', fact: 'Largest coral reef system, over 2,300 km long.' },
  { name: 'Grand Canyon', lon: -112.1, lat: 36.1, heightM: 2100, kind: 'feature', fact: 'About 446 km long, up to 1.8 km deep.' },
  { name: 'Amazon basin', lon: -60, lat: -3.4, heightM: 100, kind: 'feature', fact: 'Largest rainforest and river discharge on Earth.' },
];

interface PresetDef { id: string; label: string; icon: React.ReactNode; layers: string[]; note: string; teaches: string }

const PRESETS: PresetDef[] = [
  { id: 'physical', label: 'Physical', icon: <Mountain className="h-3.5 w-3.5" />, layers: ['ne-rivers', 'ne-lakes'], note: 'Natural Earth 110m rivers and lakes (public domain). Mountains and plateaus read the terrain: enable Terrain 3D for the hillshade.', teaches: 'Rivers and lakes at 1:110 million scale: follow the major watersheds and see how fresh water routes shape continents and settlement.' },
  { id: 'tectonic', label: 'Tectonic', icon: <Flame className="h-3.5 w-3.5" />, layers: ['plates'], note: 'PB2002 plate boundaries (Bird, 2003) via the tectonicplates dataset. The volcano ring is visible as plate-margin geometry; live volcano alerts live in Earth Watch.', teaches: 'Plate boundaries from PB2002: turn on Live too and earthquake dots line up along these edges, the classic evidence for plate tectonics.' },
  { id: 'climate', label: 'Climate', icon: <CloudSun className="h-3.5 w-3.5" />, layers: ['gibs-lst'], note: 'NASA GIBS MODIS Terra Land Surface Temperature (daily). Per-point climate projections live in Place Intel and Earth Futures.', teaches: 'Land surface temperature from NASA MODIS Terra (daily): compare deserts, forests and coasts to see how differently surfaces heat and cool.' },
  { id: 'human', label: 'Human', icon: <Users className="h-3.5 w-3.5" />, layers: ['ne-cities'], note: 'Natural Earth 110m populated places (bundled). Roads come from the OSM basemap itself.', teaches: 'Populated places from Natural Earth: city dots show where people concentrate, mostly along coasts, rivers and milder climates.' },
  { id: 'terrain', label: 'Terrain 3D', icon: <MountainSnow className="h-3.5 w-3.5" />, layers: ['terrain'], note: 'AWS terrarium DEM (Mapzen/Nextzen, open): hillshade + real 3D terrain on the 2D map. The globe renders keyless global terrain (ArcGIS elevation) so relief is real on both sides.', teaches: 'A real elevation model (AWS terrarium DEM): hillshade and 3D relief expose mountain ranges, valleys and plateaus that flat maps hide.' },
  { id: 'imagery', label: 'Imagery', icon: <Satellite className="h-3.5 w-3.5" />, layers: ['gibs-imagery'], note: 'NASA GIBS VIIRS NOAA-20 corrected reflectance, yesterday (keyless). Basemap switches to Blue Marble.', teaches: 'Corrected reflectance from VIIRS NOAA-20, yesterday: today\'s clouds, storms and snow exactly as the satellite saw them.' },
  { id: 'live', label: 'Live', icon: <Radio className="h-3.5 w-3.5" />, layers: ['rain', 'quakes'], note: 'RainViewer past-2.5h radar frames (existing proxy) + USGS M2.5+ earthquakes, last 24 h.', teaches: 'Past-2.5-hour rain radar plus USGS M2.5+ earthquakes from the last 24 hours: watch weather systems move and quakes cluster along plate edges.' },
];

interface GeoFc { type: 'FeatureCollection'; features: unknown[] }

export function MapyView() {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const globeDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const viewerRef = useRef<InstanceType<CesiumGlobal['Viewer']> | null>(null);
  const resizeObsRef = useRef<ResizeObserver | null>(null);
  const globeResizeObsRef = useRef<ResizeObserver | null>(null);
  const cesiumCtorRef = useRef<CesiumGlobal | null>(null);
  const syncRef = useRef(true);
  const syncingRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [globeReady, setGlobeReady] = useState(false);
  const [globeError, setGlobeError] = useState<string | null>(null);
  const [globeRenderUnavailable, setGlobeRenderUnavailable] = useState(false);
  const [sync, setSync] = useState(true);
  const [active, setActive] = useState<string[]>(['physical']);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const [coords, setCoords] = useState<string>('click the map for coordinates');
  const setDept = useUI((s) => s.setDept);
  const setIntelOpenRef = useRef(false);

  // ---- 2D map init
  useEffect(() => {
    let cancelled = false;
    if (!mapDivRef.current || mapRef.current) return;
    (async () => {
      const mod = await import('maplibre-gl');
      const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
      maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
      if (cancelled || !mapDivRef.current) return;
      const map = new maplibregl.Map({
      container: mapDivRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 19,
            attribution: OSM_ATTR,
          },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
      },
      center: [30, 25],
      zoom: 1.6,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');
    map.on('click', (e) => {
      setCoords(`${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)}`);
    });
    map.on('moveend', () => {
      if (!syncRef.current || syncingRef.current) return;
      const viewer = viewerRef.current;
      const Cesium = cesiumCtorRef.current;
      if (!viewer || !Cesium) return;
      const c = map.getCenter();
      syncingRef.current = true;
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(c.lng, c.lat, 2_500_000),
        duration: 1.2,
        complete: () => { syncingRef.current = false; },
        cancel: () => { syncingRef.current = false; },
      });
    });
    mapRef.current = map;
    map.on('load', () => setMapReady(true));
    // container size settles after hydration: keep the canvas in sync
    if (mapDivRef.current) {
      const ro = new ResizeObserver(() => map.resize());
      ro.observe(mapDivRef.current);
      resizeObsRef.current = ro;
    }
    })();
    return () => {
      cancelled = true;
      resizeObsRef.current?.disconnect();
      resizeObsRef.current = null;
      const m = mapRef.current;
      if (m) m.remove();
      mapRef.current = null;
    };
  }, []);

  // ---- 3D globe init (shared bootstrap: Esri imagery + keyless ArcGIS terrain)
  useEffect(() => {
    let cancelled = false;
    let result: Awaited<ReturnType<typeof initCesiumGlobe>> | null = null;
    (async () => {
      try {
        result = await initCesiumGlobe(globeDivRef.current as HTMLElement, {
          view: { lng: 30, lat: 25, height: 12_000_000 },
          onRenderUnavailable: () => setGlobeRenderUnavailable(true),
        });
        if (cancelled || !globeDivRef.current) {
          result.viewer.destroy();
          return;
        }
        const Cesium = result.Cesium;
        cesiumCtorRef.current = Cesium;
        const viewer = result.viewer;
        // famous geography pins
        for (const p of FAMOUS_PLACES) {
          viewer.entities.add({
            name: p.name,
            position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.heightM > 0 ? p.heightM : 0),
            point: { pixelSize: 9, color: p.kind === 'peak' ? Cesium.Color.fromCssColorString('#2f9e6f') : p.kind === 'deep' ? Cesium.Color.fromCssColorString('#3b6ea5') : Cesium.Color.fromCssColorString('#c2a24a'), outlineColor: Cesium.Color.WHITE, outlineWidth: 1 },
            label: {
              text: p.name + (p.heightM > 0 ? ` ${p.heightM.toLocaleString()} m` : p.heightM < 0 ? ` ${p.heightM.toLocaleString()} m` : ''),
              font: '12px sans-serif',
              fillColor: Cesium.Color.WHITE,
              outlineColor: Cesium.Color.BLACK,
              outlineWidth: 2,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
              pixelOffset: new Cesium.Cartesian2(0, -8),
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 9_000_000),
              showBackground: true,
              backgroundColor: new Cesium.Color(0.05, 0.12, 0.09, 0.75),
            },
            description: `<p>${p.fact}</p><p style="color:#8aa">Reference value from published survey data.</p>`,
          });
        }
        viewerRef.current = viewer;
        // Cesium only auto-resizes on window resize events: pin the canvas CSS to the
        // container and drive buffer resizes through the ResizeObserver below
        const cvs = viewer.cesiumWidget.canvas;
        cvs.style.width = '100%';
        cvs.style.height = '100%';
        // container size settles after hydration: keep the canvas in sync
        if (globeDivRef.current) {
          const gro = new ResizeObserver(() => {
            try { viewer.resize(); } catch { /* viewer destroyed */ }
          });
          gro.observe(globeDivRef.current);
          globeResizeObsRef.current = gro;
        }
        // globe -> map sync (Cesium camera height -> web-mercator zoom: world
        // circumference 591.66 Mm at zoom 0 / height with a 1.2 FOV factor)
        viewer.camera.changed.addEventListener(() => {
          if (!syncRef.current || syncingRef.current) return;
          const map = mapRef.current;
          if (!map) return;
          const carto = viewer.camera.positionCartographic;
          syncingRef.current = true;
          map.jumpTo({ center: [Cesium.Math.toDegrees(carto.longitude), Cesium.Math.toDegrees(carto.latitude)], zoom: Math.max(1, Math.min(19, Math.log2(591_657_550.5 / (Math.max(carto.height, 1) * 1.2)))) });
          syncingRef.current = false;
        });
        setGlobeReady(true);
      } catch (e) {
        if (!cancelled) setGlobeError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
      globeResizeObsRef.current?.disconnect();
      globeResizeObsRef.current = null;
      if (result && !result.viewer.isDestroyed?.()) result.viewer.destroy();
      viewerRef.current = null;
    };
  }, []);

  // ---- preset layer management
  const dateUTC = useMemo(() => yesterdayUTC(), []);

  const ensureSource = useCallback(async (map: MaplibreMap, id: string): Promise<void> => {
    if (map.getSource(id)) return;
    switch (id) {
      case 'ne-rivers':
        map.addSource(id, { type: 'geojson', data: '/data/ne_110m_rivers_lake_centerlines.geojson' });
        return;
      case 'ne-lakes':
        map.addSource(id, { type: 'geojson', data: '/data/ne_110m_lakes.geojson' });
        return;
      case 'ne-cities':
        map.addSource(id, { type: 'geojson', data: '/data/ne_110m_populated_places.geojson' });
        return;
      case 'plates':
        map.addSource(id, { type: 'geojson', data: '/data/PB2002_boundaries.json' });
        return;
      case 'gibs-lst':
        map.addSource(id, {
          type: 'raster',
          tiles: [`/api/tiles/gibs?layer=modis_lst&date=${dateUTC}&z={z}&x={x}&y={y}`],
          tileSize: 256,
          attribution: '<a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA EOSDIS GIBS</a>',
        });
        return;
      case 'gibs-imagery':
        map.addSource(id, {
          type: 'raster',
          tiles: [`/api/tiles/gibs?layer=viirs_noaa20&date=${dateUTC}&z={z}&x={x}&y={y}`],
          tileSize: 256,
          attribution: '<a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA EOSDIS GIBS</a>',
        });
        return;
      case 'terrain': {
        map.addSource(id, {
          type: 'raster-dem',
          tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
          encoding: 'terrarium',
          tileSize: 256,
          attribution: 'Terrain: AWS Open Data terrarium DEM (Mapzen/Nextzen)',
        });
        return;
      }
      case 'rain': {
        const res = await fetch('/api/watch/rain?lat=20&lon=45');
        if (!res.ok) throw new Error(`rain proxy HTTP ${res.status}`);
        const j = (await res.json()) as { radar?: { host: string; past: { path: string; time: number }[]; nowcast?: { path: string; time: number }[] } | null };
        const host = j.radar?.host ?? 'https://tilecache.rainviewer.com';
        const path = j.radar?.past?.[j.radar.past.length - 1]?.path;
        if (!path) throw new Error('RainViewer served no radar frames');
        map.addSource(id, {
          type: 'raster',
          tiles: [`${host}${path}/256/{z}/{x}/{y}/2/1_1.png`],
          tileSize: 256,
          // RainViewer tiles stop at z7; overzoom above instead of error tiles.
          maxzoom: 7,
          attribution: '<a href="https://www.rainviewer.com" target="_blank" rel="noreferrer">RainViewer</a>',
        });
        return;
      }
      case 'quakes':
        map.addSource(id, { type: 'geojson', data: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson' });
        return;
      default:
        return;
    }
  }, [dateUTC]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    let cancelled = false;
    (async () => {
      try {
        // remove layers not active
        for (const p of PRESETS) {
          for (const lid of p.layers) {
            if (!active.includes(p.id) && map.getLayer(lid)) map.removeLayer(lid);
            if (!active.includes(p.id) && lid !== 'terrain' && map.getSource(lid) && p.id !== 'terrain') { /* keep source cached */ }
          }
        }
        for (const pid of active) {
          const preset = PRESETS.find((x) => x.id === pid);
          if (!preset) continue;
          for (const lid of preset.layers) {
            if (cancelled) return;
            await ensureSource(map, lid);
            if (map.getLayer(lid)) continue;
            if (lid === 'terrain') {
              if (map.getTerrain()) continue;
              map.setTerrain({ source: 'terrain', exaggeration: 1.4 });
            } else if (lid === 'ne-rivers') {
              map.addLayer({ id: lid, type: 'line', source: lid, paint: { 'line-color': '#3b82c4', 'line-width': 1.4 } });
            } else if (lid === 'ne-lakes') {
              map.addLayer({ id: lid, type: 'fill', source: lid, paint: { 'fill-color': '#3b82c4', 'fill-opacity': 0.45 } });
            } else if (lid === 'ne-cities') {
              map.addLayer({
                id: lid, type: 'circle', source: lid,
                paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 2.5, 6, 6], 'circle-color': '#b3541e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 0.6 },
              });
            } else if (lid === 'plates') {
              map.addLayer({ id: lid, type: 'line', source: lid, paint: { 'line-color': '#d64545', 'line-width': 1.6, 'line-opacity': 0.85 } });
            } else if (lid === 'quakes') {
              map.addLayer({
                id: lid, type: 'circle', source: lid,
                paint: {
                  'circle-radius': ['interpolate', ['linear'], ['get', 'mag'], 2.5, 4, 6, 12],
                  'circle-color': '#e8a020', 'circle-opacity': 0.75, 'circle-stroke-color': '#7a4d00', 'circle-stroke-width': 0.8,
                },
                filter: ['==', ['geometry-type'], 'Point'],
              });
            } else {
              map.addLayer({ id: lid, type: 'raster', source: lid, paint: lid === 'rain' ? { 'raster-opacity': 0.75 } : {} });
            }
          }
        }
        setGeoErr(null);
      } catch (e) {
        if (!cancelled) setGeoErr((e as Error).message);
      }
    })();
    return () => { cancelled = true; };
  }, [active, mapReady, ensureSource]);

  const toggle = (id: string) => {
    setActive((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  };

  const activeNotes = PRESETS.filter((p) => active.includes(p.id));
  const setSyncBoth = (v: boolean) => {
    setSync(v);
    syncRef.current = v;
  };
  const openIntel = () => {
    // deep link: send the user to the Atlas where Place Intel lives
    setDept('atlas');
    setIntelOpenRef.current = true;
  };

  return (
    <div className="h-full flex flex-col">
      {/* preset chips row + one-line educational captions for active presets */}
      <div className="border-b bg-background/95">
        <div className="flex flex-wrap items-center gap-1.5 px-3 py-2">
          <span className="text-[11px] text-muted-foreground mr-1 hidden sm:inline">one click:</span>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => toggle(p.id)}
              aria-pressed={active.includes(p.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs border transition-colors ${
                active.includes(p.id) ? 'bg-primary text-primary-foreground border-primary' : 'hover:bg-accent text-muted-foreground'
              }`}
            >
              {p.icon} {p.label}
            </button>
          ))}
          <div className="flex-1" />
          <Button variant={sync ? 'default' : 'outline'} size="sm" className="h-7 text-xs" onClick={() => setSyncBoth(!sync)} aria-label="Toggle camera sync between map and globe">
            {sync ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
            {sync ? 'cameras synced' : 'cameras free'}
          </Button>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={openIntel} aria-label="Open Place Intel in Atlas">
            <Layers3 className="h-3.5 w-3.5" /> place intel
          </Button>
        </div>
        {activeNotes.map((p) => (
          <p key={p.id} className="px-3 pb-1.5 text-[11px] leading-snug text-muted-foreground">
            <span className="font-medium text-foreground/80">{p.label}:</span> {p.teaches}
          </p>
        ))}
      </div>

      {/* split view: side by side on desktop, stacked on mobile */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div className="relative flex-1 min-h-[320px] lg:min-h-0 border-b lg:border-b-0 lg:border-r" aria-label="2D map">
          <div ref={mapDivRef} className="h-full w-full" />
          {!mapReady && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground bg-background/70">
              <Loader2 className="h-4 w-4 animate-spin" /> loading 2D map...
            </div>
          )}
          <div className="absolute top-2 left-2 flex flex-col gap-1 pointer-events-none">
            <Badge variant="outline" className="bg-background/90 gap-1 pointer-events-auto"><MapIcon className="h-3 w-3" /> 2D MapLibre</Badge>
            <Badge variant="outline" className="bg-background/90 tnum pointer-events-auto">{coords}</Badge>
          </div>
        </div>
        <div className="relative flex-1 min-h-[320px] lg:min-h-0" aria-label="3D globe">
          <div ref={globeDivRef} className="h-full w-full" />
          {!globeReady && !globeError && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground bg-background/70">
              <Loader2 className="h-4 w-4 animate-spin" /> loading 3D globe...
            </div>
          )}
          {globeError && (
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <p className="text-sm text-destructive text-center">3D globe failed to load: {globeError}. The 2D map keeps working.</p>
            </div>
          )}
          <div className="absolute top-2 left-2 pointer-events-none">
            <Badge variant="outline" className="bg-background/90 gap-1 pointer-events-auto"><Globe2 className="h-3 w-3" /> 3D Cesium globe</Badge>
            <p className="text-[10px] text-muted-foreground bg-background/90 rounded px-1.5 py-0.5 pointer-events-auto max-w-[260px]">
              satellite imagery + keyless global terrain; pins, labels and camera sync live
            </p>
          </div>
          {globeRenderUnavailable && (
            <div className="absolute inset-x-4 bottom-4 pointer-events-auto">
              <div className="rounded-xl border bg-background/95 backdrop-blur px-3 py-2 text-xs text-muted-foreground shadow-sm">
                <span className="font-medium text-foreground">3D globe notice:</span> this device cannot rasterize the Cesium globe surface (software GPU or blocked WebGL). Everything else keeps working; on a hardware-accelerated browser the globe renders with satellite imagery, terrain and pins.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* status strip */}
      <div className="border-t px-3 py-2 text-[11px] text-muted-foreground space-y-1 max-h-24 overflow-y-auto scroll-slim bg-background">
        {(mapReady && globeReady) || globeError ? null : (
          <div className="flex items-center gap-2">
            <Skeleton className="h-3 w-40" />
          </div>
        )}
        {geoErr && <p className="text-amber-600">preset data error: {geoErr}</p>}
        {activeNotes.length ? (
          activeNotes.map((p) => (
            <p key={p.id}><span className="font-medium text-foreground/80">{p.label}:</span> {p.note}</p>
          ))
        ) : (
          <p>Click a preset chip to light up a curated geography stack. Pins on the globe: {FAMOUS_PLACES.length} famous places with reference elevations and depths.</p>
        )}
        <p>Waves icon note: ocean depths show as negative heights on pins (Mariana Trench, Dead Sea). Terrain: terrarium DEM hillshade on the 2D map; keyless ArcGIS global elevation on the 3D globe.</p>
        <p className="flex items-center gap-1"><Waves className="h-3 w-3" /> sources: Natural Earth, PB2002 plates, NASA GIBS, AWS terrarium DEM, RainViewer, USGS, OpenStreetMap.</p>
      </div>
    </div>
  );
}
