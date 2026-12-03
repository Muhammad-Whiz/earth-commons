'use client'

import { create } from 'zustand'

export type DeptId =
  | 'atlas'
  | 'mapy'
  | 'geonews'
  | 'gislab'
  | 'thesis'
  | 'notes'
  | 'testinglab'
  | 'timemachine'
  | 'globe3d'
  | 'futures'
  | 'academy'
  | 'research'
  | 'builder'
  | 'intelligence'
  | 'workspace'
  | 'network'
  | 'watch'
  | 'library'
  | 'solutions'
  | 'integrations'
  | 'coverage'

export type BasemapId =
  | 'osm'
  | 'maptiler_streets'
  | 'maptiler_satellite'
  | 'gibs_bluemarble'
  | 'gibs_viirs'

export interface IdentifiedInfo {
  lng: number
  lat: number
  display?: string
  country?: string
  city?: string
  loading: boolean
}

interface UIState {
  activeDept: DeptId
  setDept: (d: DeptId) => void
  basemap: BasemapId
  setBasemap: (b: BasemapId) => void
  showCountries: boolean
  showPlaces: boolean
  toggleCountries: () => void
  togglePlaces: () => void
  measureMode: boolean
  setMeasureMode: (v: boolean) => void
  measurePoints: [number, number][]
  addMeasurePoint: (p: [number, number]) => void
  clearMeasure: () => void
  identified: IdentifiedInfo | null
  setIdentified: (i: IdentifiedInfo | null) => void
  mapReady: boolean
  setMapReady: (v: boolean) => void
  // live map viewport (updated by the Atlas view's map on moveend)
  mapCenter: { lng: number; lat: number; zoom: number }
  setMapCenter: (c: { lng: number; lat: number; zoom: number }) => void
  // cross-department: save the identified place into My Workspace
  pendingSavedPlace: { lng: number; lat: number; label?: string } | null
  requestSavePlace: (p: { lng: number; lat: number; label?: string }) => void
  clearPendingSavedPlace: () => void
  // cross-department: fly the Atlas to a coordinate (Earth Intelligence, etc.)
  pendingFlyTo: { lng: number; lat: number; zoom?: number; label?: string } | null
  requestFlyTo: (p: { lng: number; lat: number; zoom?: number; label?: string }) => void
  clearPendingFlyTo: () => void
  // V3 Phase 10: collaboration pins on the Atlas map
  pendingAnnotation: { projectId: string; lng?: number; lat?: number } | null
  requestDropPin: (projectId: string) => void
  setPendingAnnotationCoords: (lng: number, lat: number) => void
  clearPendingAnnotation: () => void
  atlasPinProjectId: string | null
  setAtlasPinProject: (id: string | null) => void
  // auth dialog opened from anywhere in the shell
  authOpen: boolean
  setAuthOpen: (v: boolean) => void
  // V3 Phase 11 data depth: uploaded datasets rendered as Atlas layers
  atlasDatasets: AtlasDatasetLayer[]
  addAtlasDataset: (d: { id: string; name: string; fc: AtlasDatasetLayer['fc'] }) => void
  removeAtlasDataset: (id: string) => void
  toggleAtlasDataset: (id: string) => void
  // fly the Atlas to a dataset bbox once the map is ready
  pendingDatasetFit: string | null
  requestDatasetFit: (id: string) => void
  clearDatasetFit: () => void
  // V3 Phase 11: cross-department handoff of a dataset FeatureCollection into GIS LAB slot A
  gislabHandoff: { fc: AtlasDatasetLayer['fc']; label: string; datasetId?: string } | null
  requestGisLabHandoff: (fc: AtlasDatasetLayer['fc'], label: string, datasetId?: string) => void
  clearGisLabHandoff: () => void
}

export interface AtlasDatasetLayer {
  id: string
  name: string
  visible: boolean
  fc: { type: 'FeatureCollection'; features: Array<{ type: 'Feature'; properties?: Record<string, unknown> | null; geometry: { type: string; coordinates?: unknown } | null }> }
}

export const useUI = create<UIState>((set) => ({
  activeDept: 'atlas',
  setDept: (d) => {
    set({ activeDept: d })
    try {
      localStorage.setItem('ec-last-dept', d)
    } catch {
      // storage unavailable (private mode): session-only memory is fine
    }
  },
  basemap: 'osm',
  setBasemap: (b) => set({ basemap: b }),
  showCountries: true,
  showPlaces: true,
  toggleCountries: () => set((s) => ({ showCountries: !s.showCountries })),
  togglePlaces: () => set((s) => ({ showPlaces: !s.showPlaces })),
  measureMode: false,
  setMeasureMode: (v) => set({ measureMode: v }),
  measurePoints: [],
  addMeasurePoint: (p) =>
    set((s) => ({ measurePoints: [...s.measurePoints, p] })),
  clearMeasure: () => set({ measurePoints: [] }),
  identified: null,
  setIdentified: (i) => set({ identified: i }),
  mapReady: false,
  setMapReady: (v) => set({ mapReady: v }),
  mapCenter: { lng: 67.0, lat: 25.5, zoom: 2.4 },
  setMapCenter: (c) => set({ mapCenter: c }),
  pendingSavedPlace: null,
  requestSavePlace: (p) => set({ pendingSavedPlace: p, activeDept: 'workspace' }),
  clearPendingSavedPlace: () => set({ pendingSavedPlace: null }),
  pendingFlyTo: null,
  requestFlyTo: (p) => set({ pendingFlyTo: p, activeDept: 'atlas' }),
  clearPendingFlyTo: () => set({ pendingFlyTo: null }),
  pendingAnnotation: null,
  requestDropPin: (projectId) => set({ pendingAnnotation: { projectId }, atlasPinProjectId: projectId, activeDept: 'atlas' }),
  setPendingAnnotationCoords: (lng, lat) => set((s) => (s.pendingAnnotation ? { pendingAnnotation: { ...s.pendingAnnotation, lng, lat } } : {})),
  clearPendingAnnotation: () => set({ pendingAnnotation: null }),
  atlasPinProjectId: null,
  setAtlasPinProject: (id) => set({ atlasPinProjectId: id }),
  authOpen: false,
  setAuthOpen: (v) => set({ authOpen: v }),
  atlasDatasets: [],
  addAtlasDataset: (d) =>
    set((s) =>
      s.atlasDatasets.some((x) => x.id === d.id)
        ? { activeDept: 'atlas', pendingDatasetFit: d.id }
        : {
            activeDept: 'atlas',
            atlasDatasets: [...s.atlasDatasets, { id: d.id, name: d.name, visible: true, fc: d.fc }],
            pendingDatasetFit: d.id,
          },
    ),
  removeAtlasDataset: (id) => set((s) => ({ atlasDatasets: s.atlasDatasets.filter((x) => x.id !== id) })),
  toggleAtlasDataset: (id) =>
    set((s) => ({ atlasDatasets: s.atlasDatasets.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x)) })),
  pendingDatasetFit: null,
  requestDatasetFit: (id) => set({ pendingDatasetFit: id }),
  clearDatasetFit: () => set({ pendingDatasetFit: null }),
  gislabHandoff: null,
  requestGisLabHandoff: (fc, label, datasetId) =>
    set({ gislabHandoff: { fc, label, datasetId }, activeDept: 'gislab' }),
  clearGisLabHandoff: () => set({ gislabHandoff: null }),
}))
