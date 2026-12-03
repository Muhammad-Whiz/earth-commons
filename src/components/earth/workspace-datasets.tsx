'use client'

/**
 * V3 Phase 11 data depth: the Workspace Datasets tab.
 * Drag-drop CSV/GeoJSON/zipped-shapefile/GeoPackage upload (validated
 * server-side, stored in the DB), dataset list with honest metadata (feature
 * count, rejected rows, columns, size), and handoffs: View in Atlas (dataset
 * becomes a map layer) and Send to GIS LAB (loads the dataset into input slot A).
 */

import { useCallback, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Upload, Database, Trash2, Map as MapIcon, FlaskConical, Loader2, AlertTriangle } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useSession } from 'next-auth/react'
import { useUI } from '@/lib/store'

interface DatasetMeta {
  id: string
  name: string
  format: string
  featureCount: number
  geomTypes: string[]
  bbox: number[] | null
  columns: string[]
  droppedFeatures: number
  sizeBytes: number
  createdAt: string
  projectId: string | null
  project?: { title: string } | null
}

interface CollabProject {
  id: string
  title: string
  myRole?: string
}

const MAX_FILE_BYTES = 3_000_000
const MAX_ZIP_BYTES = 6_000_000 // shapefile zip or GeoPackage cap (decoded size is re-checked server-side)

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok) {
    if (res.status === 401) throw new Error('You are signed out, sign in to upload datasets')
    throw new Error(data?.error ?? `Request failed (${res.status})`)
  }
  return data as T
}

export function WorkspaceDatasets() {
  const { data: session } = useSession()
  const qc = useQueryClient()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [projectId, setProjectId] = useState<string>('none')
  const [dragOver, setDragOver] = useState(false)
  const [uploadErr, setUploadErr] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const signedIn = !!session?.user

  const datasetsQ = useQuery<{ datasets: DatasetMeta[] }>({
    queryKey: ['workspace-datasets'],
    queryFn: () => api('/api/datasets'),
    enabled: signedIn,
  })
  const projectsQ = useQuery<{ projects: CollabProject[] }>({
    queryKey: ['workspace-datasets-projects'],
    queryFn: () => api('/api/collab/projects').then((d) => d as unknown as { projects: CollabProject[] }),
    enabled: signedIn,
  })

  const upload = useMutation({
    mutationFn: async (args: { fileName: string; format: 'geojson' | 'csv' | 'shapefile' | 'gpkg'; content: string }) => {
      return api<{ dataset: DatasetMeta; note: string | null }>('/api/datasets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || args.fileName.replace(/\.[^.]+$/, '').slice(0, 120) || 'Untitled dataset',
          format: args.format,
          projectId: projectId === 'none' ? null : projectId,
          content: args.content,
        }),
      })
    },
    onSuccess: (d) => {
      setUploadErr(null)
      setName('')
      void qc.invalidateQueries({ queryKey: ['workspace-datasets'] })
      toast({
        title: `Dataset stored: ${d.dataset.name}`,
        description: `${d.dataset.featureCount} features validated and saved${d.note ? `. ${d.note}` : ''}`,
      })
    },
    onError: (e: Error) => setUploadErr(e.message),
  })

  const handleFiles = useCallback(
    (files: FileList | null) => {
      setUploadErr(null)
      const file = files?.[0]
      if (!file) return
      const lower = file.name.toLowerCase()
      const isZip = lower.endsWith('.zip')
      const isGpkg = lower.endsWith('.gpkg')
      const isText = lower.endsWith('.csv') || lower.endsWith('.geojson') || lower.endsWith('.json')
      if (!isZip && !isGpkg && !isText) {
        setUploadErr('Unsupported file type: upload a .geojson, .json (GeoJSON), .csv file, a .zip containing a shapefile (.shp/.shx/.dbf) or a .gpkg GeoPackage')
        return
      }
      if (file.size > (isZip || isGpkg ? MAX_ZIP_BYTES : MAX_FILE_BYTES)) {
        setUploadErr(`File is ${humanSize(file.size)}, the upload cap is ${humanSize(isZip || isGpkg ? MAX_ZIP_BYTES : MAX_FILE_BYTES)}${isZip ? ' for a shapefile zip' : isGpkg ? ' for a GeoPackage' : ''}. Split the file or simplify the geometries.`)
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        if (isZip || isGpkg) {
          // data URL: data:application/zip;base64,XXXX -> bare base64 for the API
          const result = String(reader.result ?? '')
          const content = result.slice(result.indexOf(',') + 1)
          if (!content) {
            setUploadErr(`Could not read the ${isGpkg ? 'GeoPackage' : 'zip'} locally (empty base64 payload)`)
            return
          }
          upload.mutate({ fileName: file.name, format: isGpkg ? 'gpkg' : 'shapefile', content })
        } else {
          upload.mutate({ fileName: file.name, format: lower.endsWith('.csv') ? 'csv' : 'geojson', content: String(reader.result ?? '') })
        }
      }
      reader.onerror = () => setUploadErr('Could not read the file locally (FileReader error)')
      if (isZip || isGpkg) reader.readAsDataURL(file)
      else reader.readAsText(file)
    },
    [upload],
  )

  const viewInAtlas = useMutation({
    mutationFn: async (id: string) => {
      const d = await api<{ dataset: { id: string; name: string; data: unknown } }>(`/api/datasets/${id}`)
      return d.dataset
    },
    onSuccess: (ds) => {
      useUI.getState().addAtlasDataset({ id: ds.id, name: ds.name, fc: ds.data as never })
      toast({ title: `Layer loaded on Atlas: ${ds.name}`, description: 'Toggle or remove it in the Atlas layers panel' })
    },
    onError: (e: Error) => toast({ title: 'Could not load on Atlas', description: e.message, variant: 'destructive' }),
  })

  const sendToGisLab = useMutation({
    mutationFn: async (id: string) => {
      const d = await api<{ dataset: { id: string; name: string; data: unknown } }>(`/api/datasets/${id}`)
      return d.dataset
    },
    onSuccess: (ds) => {
      useUI.getState().requestGisLabHandoff(ds.data as never, `dataset: ${ds.name}`, ds.id)
    },
    onError: (e: Error) => toast({ title: 'Could not send to GIS LAB', description: e.message, variant: 'destructive' }),
  })

  const del = useMutation({
    mutationFn: async (id: string) => api<{ ok: boolean }>(`/api/datasets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['workspace-datasets'] })
      useUI.getState().removeAtlasDataset(del.variables as string)
      toast({ title: 'Dataset deleted' })
    },
    onError: (e: Error) => toast({ title: 'Delete failed', description: e.message, variant: 'destructive' }),
  })

  if (!signedIn) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          <Database className="h-8 w-8 mx-auto mb-2 text-primary/60" />
          Sign in to upload CSV, GeoJSON, zipped shapefile or GeoPackage datasets, render them as Atlas layers and run GIS LAB operations on them.
        </CardContent>
      </Card>
    )
  }

  const datasets = datasetsQ.data?.datasets ?? []
  const projects = projectsQ.data?.projects ?? []

  return (
    <div className="space-y-3 pb-6">
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-primary" />
            <p className="text-sm font-semibold">Upload a dataset</p>
            <span className="text-xs text-muted-foreground ml-auto">max 3 MB text / 6 MB shapefile zip or GeoPackage, 20,000 features, validated server-side</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <Input
              placeholder="Dataset name (defaults to the file name)"
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              aria-label="Dataset name"
            />
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger aria-label="Attach to project">
                <SelectValue placeholder="Attach to project" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No project (personal)</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div
            role="button"
            tabIndex={0}
            aria-label="Dataset drop zone"
            className={`border-2 border-dashed rounded-xl p-6 text-center text-sm transition-colors cursor-pointer ${
              dragOver ? 'border-primary bg-primary/5' : 'border-muted-foreground/30 hover:border-primary/50'
            }`}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                fileRef.current?.click()
              }
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              handleFiles(e.dataTransfer.files)
            }}
          >
            {upload.isPending ? (
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Validating and storing...
              </span>
            ) : (
              <>
                <p>Drag and drop a <span className="font-medium">.geojson</span>, <span className="font-medium">.json</span>, <span className="font-medium">.csv</span>, a zipped <span className="font-medium">shapefile (.zip)</span> or a <span className="font-medium">GeoPackage (.gpkg)</span> here, or click to pick one.</p>
                <p className="text-xs text-muted-foreground mt-1">
                  CSV files must include latitude and longitude columns (lat / latitude / y and lon / lng / longitude / x); every row becomes a map point. GeoJSON features are validated coordinate-by-coordinate. Shapefile zips must contain a .shp with its .shx and .dbf sidecars (.prj honored when present). GeoPackage .gpkg files are read as real SQLite with WGS84 (SRID 4326) geometries; projected files are rejected with the exact SRID.
                </p>
              </>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".geojson,.json,.csv,.zip,.gpkg"
              className="hidden"
              onChange={(e) => {
                handleFiles(e.target.files)
                e.currentTarget.value = ''
              }}
            />
          </div>
          {uploadErr && (
            <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-md p-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{uploadErr}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {datasetsQ.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[0, 1].map((i) => (
            <Card key={i}>
              <CardContent className="p-4 h-20" />
            </Card>
          ))}
        </div>
      ) : datasets.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No datasets yet. Upload a GeoJSON, CSV, zipped shapefile or GeoPackage above: it is stored in the database, can be rendered as an Atlas layer and analyzed in GIS LAB.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {datasets.map((d) => (
            <Card key={d.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{d.name}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <Badge variant="outline" className="text-[10px] uppercase">{d.format}</Badge>
                      <span className="text-xs text-muted-foreground">{d.featureCount} features</span>
                      {d.geomTypes.length > 0 && (
                        <span className="text-xs text-muted-foreground">· {d.geomTypes.join(', ')}</span>
                      )}
                      {d.project && <Badge variant="secondary" className="text-[10px]">{d.project.title}</Badge>}
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {humanSize(d.sizeBytes)} · {d.columns.length} column{d.columns.length === 1 ? '' : 's'}
                      {d.droppedFeatures > 0 ? ` · ${d.droppedFeatures} rejected by validation` : ''} · {new Date(d.createdAt).toLocaleString()}
                    </p>
                    {d.columns.length > 0 && (
                      <p className="text-[10px] text-muted-foreground mt-0.5 truncate">columns: {d.columns.slice(0, 8).join(', ')}{d.columns.length > 8 ? '...' : ''}</p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                    aria-label={`Delete dataset ${d.name}`}
                    onClick={() => del.mutate(d.id)}
                  >
                    {del.isPending && del.variables === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  </Button>
                </div>
                <div className="flex gap-2 mt-3">
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => viewInAtlas.mutate(d.id)} disabled={viewInAtlas.isPending}>
                    {viewInAtlas.isPending && viewInAtlas.variables === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapIcon className="h-3.5 w-3.5" />} View in Atlas
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => sendToGisLab.mutate(d.id)} disabled={sendToGisLab.isPending}>
                    {sendToGisLab.isPending && sendToGisLab.variables === d.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />} GIS LAB
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
