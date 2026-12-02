'use client'

/**
 * EARTH COMMONS Testing Lab view
 *
 * Left: calculator catalog (self-describing, fetched from GET /api/testinglab),
 * grouped by discipline. Middle: the selected calculator with labeled inputs,
 * big tnum result, formula + assumption lines, and a collapsible
 * "verification" table straight from the server's TESTCASES. Right:
 * report cart (Markdown export) + CSV/GeoJSON file analyzer.
 *
 * Honesty: every result card shows the formula, the assumptions and the
 * attribution; every calculator shows the values it is verified against.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Calculator as CalculatorIcon,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileWarning,
  FlaskConical,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { toast } from '@/hooks/use-toast'

// ---------------------------------------------------------------------------
// types (mirror the API)
// ---------------------------------------------------------------------------

interface InputSpec {
  name: string
  label: string
  type: 'number' | 'string'
  unit?: string
  placeholder?: string
  default?: number | string
  hint?: string
}

interface CatalogTestCase {
  args: (number | string)[]
  expected: number | string
  tolerance: number
  note: string
}

interface CatalogCalculator {
  id: string
  name: string
  group: string
  formula: string
  units: string
  assumption: string
  attribution: string
  inputs: InputSpec[]
  testCases: CatalogTestCase[]
}

interface Catalog {
  calculators: CatalogCalculator[]
  groups: string[]
  testCasesTotal: number
  api?: { postModes: string[] }
  generatedAt?: string
}

interface RunResponse {
  calculator: string
  result: number | string | Record<string, unknown>
  unit: string
  display?: string
  formula: string
  assumption?: string
  attribution?: string
  workedExample?: string | null
  tookMs: number
  ranAt: string
}

interface FileStats {
  kind: 'geojson' | 'csv'
  filename: string
  bytes: number
  summary: Record<string, unknown>
  warnings: string[]
  analyzedAt: string
}

interface CartEntry {
  key: string
  calculator: string
  name: string
  inputs: Record<string, number | string>
  result: number | string | Record<string, unknown>
  unit: string
  display?: string
  formula: string
  timestamp: string
}

interface CsvColumn {
  name: string
  numeric: boolean
  nonEmptyCount: number
  emptyCount: number
  min?: number
  max?: number
  mean?: number
  distinctCount?: number
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function fmt(n: number): string {
  if (Number.isNaN(n)) return 'NaN'
  if (!Number.isFinite(n)) return n > 0 ? 'Infinity' : '-Infinity'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(n)
}

function valueText(v: number | string | Record<string, unknown>): string {
  if (typeof v === 'number') return fmt(v)
  if (typeof v === 'string') return v
  return JSON.stringify(v)
}

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// ---------------------------------------------------------------------------
// component
// ---------------------------------------------------------------------------

export function TestingLabView() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inputValues, setInputValues] = useState<Record<string, string>>({})
  const [runResult, setRunResult] = useState<RunResponse | null>(null)
  const [running, setRunning] = useState(false)
  const [runError, setRunError] = useState<string | null>(null)
  const [verificationOpen, setVerificationOpen] = useState(false)

  const [cart, setCart] = useState<CartEntry[]>([])
  const [reportBusy, setReportBusy] = useState(false)
  const [reportMsg, setReportMsg] = useState<string | null>(null)

  const [fileStats, setFileStats] = useState<FileStats | null>(null)
  const [fileBusy, setFileBusy] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    fetch('/api/testinglab')
      .then((r) => r.json())
      .then((d: Catalog & { error?: string }) => {
        if (d.error) setCatalogError(d.error)
        else setCatalog(d)
      })
      .catch(() => setCatalogError('GET /api/testinglab failed: catalog unavailable.'))
  }, [])

  const selected = useMemo(
    () => catalog?.calculators.find((c) => c.id === selectedId) ?? null,
    [catalog, selectedId],
  )

  const grouped = useMemo(() => {
    const byGroup = new Map<string, CatalogCalculator[]>()
    for (const c of catalog?.calculators ?? []) {
      const list = byGroup.get(c.group) ?? []
      list.push(c)
      byGroup.set(c.group, list)
    }
    return byGroup
  }, [catalog])

  const selectCalculator = useCallback((c: CatalogCalculator) => {
    setSelectedId(c.id)
    setRunResult(null)
    setRunError(null)
    setVerificationOpen(false)
    // Prefill honestly: use the calculator's first verified test case so the
    // first Run reproduces the published verification value.
    const tc = c.testCases[0]
    const pre: Record<string, string> = {}
    if (tc && tc.args.length === c.inputs.length) {
      c.inputs.forEach((spec, idx) => {
        const arg = tc.args[idx]
        pre[spec.name] = typeof arg === 'number' ? String(arg) : String(arg)
      })
    } else {
      for (const spec of c.inputs) {
        pre[spec.name] = spec.default !== undefined ? String(spec.default) : ''
      }
    }
    setInputValues(pre)
  }, [])

  async function runSelected() {
    if (!selected) return
    setRunning(true)
    setRunError(null)
    try {
      const res = await fetch('/api/testinglab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ calculator: selected.id, inputs: inputValues }),
      })
      const d = (await res.json()) as RunResponse & { error?: string }
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`)
      setRunResult(d)
    } catch (e) {
      setRunResult(null)
      setRunError(e instanceof Error ? e.message : 'Run failed')
    } finally {
      setRunning(false)
    }
  }

  function addToReport() {
    if (!runResult || !selected) return
    const entry: CartEntry = {
      key: `${selected.id}-${runResult.ranAt}-${cart.length}`,
      calculator: selected.id,
      name: selected.name,
      inputs: { ...inputValues },
      result: runResult.result,
      unit: runResult.unit,
      display: runResult.display,
      formula: runResult.formula,
      timestamp: runResult.ranAt,
    }
    setCart((c) => [...c, entry])
    setReportMsg(null)
  }

  // One-line summary for notes and papers:
  // "<calculator name>: <primary result value> (<method note>)" where the
  // method note is the exact formula the server reported for this run.
  async function copyResultOneLiner() {
    if (!runResult) return
    const name = selected?.name ?? runResult.calculator
    const value = `${runResult.display ?? valueText(runResult.result)}${runResult.unit ? ` ${runResult.unit}` : ''}`
    const line = `${name}: ${value} (${runResult.formula})`
    try {
      await navigator.clipboard.writeText(line)
      toast({ title: 'Calculation copied', description: line })
    } catch (e) {
      toast({
        title: 'Copy failed',
        description: e instanceof Error ? e.message : 'the clipboard is unavailable in this browser context',
        variant: 'destructive',
      })
    }
  }

  function addFileToReport() {
    if (!fileStats) return
    const entry: CartEntry = {
      key: `analyze-file-${fileStats.analyzedAt}-${cart.length}`,
      calculator: 'analyze-file',
      name: `File analysis: ${fileStats.filename}`,
      inputs: { filename: fileStats.filename, kind: fileStats.kind },
      result: fileStats.summary,
      unit: 'file stats',
      formula: 'Turf.js geodesic measurements / per-column CSV statistics (see summary)',
      timestamp: fileStats.analyzedAt,
    }
    setCart((c) => [...c, entry])
    setReportMsg(null)
  }

  async function generateReport() {
    if (cart.length === 0) return
    setReportBusy(true)
    setReportMsg(null)
    try {
      const res = await fetch('/api/testinglab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report: cart.map((c) => ({
            calculator: c.calculator,
            inputs: c.inputs,
            result: c.result,
            unit: c.unit,
            formula: c.formula,
            timestamp: c.timestamp,
          })),
        }),
      })
      const d = (await res.json()) as { report?: string; error?: string; ranCount?: number; errorCount?: number }
      if (!res.ok || !d.report) throw new Error(d.error ?? `HTTP ${res.status}`)
      downloadText('earth-commons-calculation-report.md', d.report)
      setReportMsg(`Report generated: ${cart.length} entr${cart.length === 1 ? 'y' : 'ies'}, downloaded as .md`)
    } catch (e) {
      setReportMsg(e instanceof Error ? e.message : 'Report generation failed')
    } finally {
      setReportBusy(false)
    }
  }

  async function analyzeFileText(filename: string, content: string) {
    setFileBusy(true)
    setFileError(null)
    setFileStats(null)
    try {
      const res = await fetch('/api/testinglab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'analyze-file', filename, content }),
      })
      const d = (await res.json()) as FileStats & { error?: string }
      if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`)
      setFileStats(d)
    } catch (e) {
      setFileError(e instanceof Error ? e.message : 'File analysis failed')
    } finally {
      setFileBusy(false)
    }
  }

  function onPickFile(file: File | null | undefined) {
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      setFileError(`"${file.name}" is ${(file.size / 1048576).toFixed(2)} MB; the honest limit is 2 MB.`)
      return
    }
    file
      .text()
      .then((content) => analyzeFileText(file.name, content))
      .catch(() => setFileError('Could not read the file as text (binary files are not supported honestly).'))
  }

  // ---------------------------------------------------------------------------
  // render
  // ---------------------------------------------------------------------------

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 flex">
        {/* LEFT: catalog */}
        <div className="w-72 shrink-0 border-r overflow-y-auto scroll-slim">
          <div className="p-3 space-y-3">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Calculator catalog {catalog ? `(${catalog.calculators.length})` : ''}
              </h3>
            </div>
            {catalogError && (
              <div className="text-xs text-red-600 dark:text-red-400 border border-red-300 dark:border-red-800 rounded p-2">
                {catalogError}
              </div>
            )}
            {!catalog && !catalogError && <div className="text-xs text-muted-foreground">Loading catalog...</div>}
            {catalog &&
              catalog.groups
                .filter((g) => grouped.has(g))
                .map((group) => (
                  <div key={group}>
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">{group}</div>
                    <div className="space-y-1">
                      {(grouped.get(group) ?? []).map((c) => (
                        <button
                          key={c.id}
                          onClick={() => selectCalculator(c)}
                          className={`w-full text-left rounded border px-2 py-1.5 transition-colors ${
                            selectedId === c.id
                              ? 'border-primary/60 bg-primary/10'
                              : 'border-border hover:border-primary/40 hover:bg-muted/60'
                          }`}
                        >
                          <div className="text-xs font-medium leading-tight">{c.name}</div>
                          <div className="text-[10px] text-muted-foreground font-mono truncate mt-0.5" title={c.formula}>
                            {c.formula}
                          </div>
                          <div className="flex items-center gap-1 mt-1">
                            <Badge variant="outline" className="text-[9px] px-1 py-0">
                              {c.units}
                            </Badge>
                            {c.testCases.length > 0 && (
                              <Badge variant="outline" className="text-[9px] px-1 py-0">
                                <ShieldCheck className="h-2.5 w-2.5 mr-0.5" /> {c.testCases.length}
                              </Badge>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                    <Separator className="my-2" />
                  </div>
                ))}
            {catalog && (
              <div className="text-[10px] text-muted-foreground">
                {catalog.testCasesTotal} verified test cases in total. Catalog generated {catalog.generatedAt?.slice(0, 19)} UTC.
              </div>
            )}
          </div>
        </div>

        {/* MIDDLE: calculator panel */}
        <div className="flex-1 min-w-0 overflow-y-auto scroll-slim">
          <div className="max-w-3xl mx-auto p-4 space-y-4">
            {!selected && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <CalculatorIcon className="h-4 w-4" /> Testing Lab
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground space-y-2">
                  <p>
                    Every calculator on the left is mathematically documented: formula, units, assumptions, attribution,
                    and a verification table of published or identity-anchored test values. Pick one to run it.
                  </p>
                  <p>
                    All runs execute server-side in <span className="font-mono">/api/testinglab</span> and return the
                    exact formula and worked example. Non-finite results (for example a vertical slope) are reported as
                    Infinity, never faked.
                  </p>
                </CardContent>
              </Card>
            )}

            {selected && (
              <>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">{selected.name}</CardTitle>
                    <div className="text-[11px] font-mono text-muted-foreground mt-1">{selected.formula}</div>
                    <div className="flex items-center gap-1 mt-1">
                      <Badge variant="outline" className="text-[10px]">
                        {selected.group}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {selected.units}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      {selected.inputs.map((spec) => (
                        <div key={spec.name} className="space-y-1">
                          <Label htmlFor={`in-${spec.name}`} className="text-xs">
                            {spec.label}
                            {spec.unit ? <span className="text-muted-foreground"> ({spec.unit})</span> : null}
                          </Label>
                          <Input
                            id={`in-${spec.name}`}
                            className="tnum h-8 text-xs"
                            value={inputValues[spec.name] ?? ''}
                            placeholder={spec.placeholder}
                            onChange={(e) => setInputValues((v) => ({ ...v, [spec.name]: e.target.value }))}
                          />
                          {spec.hint && <div className="text-[10px] text-muted-foreground">{spec.hint}</div>}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" onClick={runSelected} disabled={running}>
                        <Play className="h-3.5 w-3.5 mr-1" /> {running ? 'Running...' : 'Run'}
                      </Button>
                      <Button size="sm" variant="outline" onClick={addToReport} disabled={!runResult}>
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add to report cart
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={copyResultOneLiner}
                        disabled={!runResult}
                        aria-label="Copy the calculation result as a one-line summary"
                      >
                        <Copy className="h-3.5 w-3.5 mr-1" /> Copy
                      </Button>
                      {runResult && (
                        <span className="text-[10px] text-muted-foreground ml-auto">server time {fmt(runResult.tookMs)} ms</span>
                      )}
                    </div>
                    {runError && (
                      <div className="text-xs text-red-600 dark:text-red-400 border border-red-300 dark:border-red-800 rounded p-2 font-mono">
                        {runError}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {runResult && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Result</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="tnum text-3xl font-semibold break-all">{runResult.display ?? valueText(runResult.result)}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {runResult.unit}
                        </Badge>
                      </div>
                      {typeof runResult.result === 'object' && (
                        <pre className="tnum text-[11px] bg-muted rounded p-2 overflow-x-auto scroll-slim">
                          {JSON.stringify(runResult.result, null, 2)}
                        </pre>
                      )}
                      <div className="text-[11px] space-y-1 border-t pt-2">
                        <div>
                          <span className="text-muted-foreground uppercase text-[10px] tracking-wider mr-1">Formula:</span>
                          <span className="font-mono">{runResult.formula}</span>
                        </div>
                        {runResult.assumption && (
                          <div>
                            <span className="text-muted-foreground uppercase text-[10px] tracking-wider mr-1">Assumptions:</span>
                            {runResult.assumption}
                          </div>
                        )}
                        {runResult.attribution && (
                          <div>
                            <span className="text-muted-foreground uppercase text-[10px] tracking-wider mr-1">Attribution:</span>
                            {runResult.attribution}
                          </div>
                        )}
                        {runResult.workedExample && (
                          <div>
                            <span className="text-muted-foreground uppercase text-[10px] tracking-wider mr-1">Worked example:</span>
                            <span className="font-mono">{runResult.workedExample}</span>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {selected.testCases.length > 0 && (
                  <Collapsible open={verificationOpen} onOpenChange={setVerificationOpen}>
                    <Card>
                      <CollapsibleTrigger asChild>
                        <button className="w-full text-left">
                          <CardHeader className="pb-2">
                            <CardTitle className="text-sm flex items-center gap-2">
                              {verificationOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                              <ShieldCheck className="h-4 w-4 text-green-600 dark:text-green-400" />
                              Verification: verified against known values ({selected.testCases.length})
                            </CardTitle>
                          </CardHeader>
                        </button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <CardContent className="pt-0">
                          <div className="overflow-x-auto scroll-slim">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="text-[10px]">Args</TableHead>
                                  <TableHead className="text-[10px]">Expected</TableHead>
                                  <TableHead className="text-[10px]">Tolerance</TableHead>
                                  <TableHead className="text-[10px]">Anchor</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {selected.testCases.map((tc, i) => (
                                  <TableRow key={i}>
                                    <TableCell className="tnum text-[11px] max-w-48 truncate" title={tc.args.map((a) => String(a)).join(', ')}>
                                      {tc.args.map((a) => (typeof a === 'string' ? JSON.stringify(a) : String(a))).join(', ')}
                                    </TableCell>
                                    <TableCell className="tnum text-[11px] max-w-48 truncate" title={String(tc.expected)}>
                                      {String(tc.expected)}
                                    </TableCell>
                                    <TableCell className="tnum text-[11px]">{tc.tolerance === 0 ? 'exact' : `± ${tc.tolerance}`}</TableCell>
                                    <TableCell className="text-[10px] text-muted-foreground max-w-64" title={tc.note}>
                                      <span className="line-clamp-2">{tc.note}</span>
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </CardContent>
                      </CollapsibleContent>
                    </Card>
                  </Collapsible>
                )}
              </>
            )}
          </div>
        </div>

        {/* RIGHT: report cart + file analyze */}
        <div className="w-80 shrink-0 border-l overflow-y-auto scroll-slim">
          <div className="p-3 space-y-4">
            {/* report cart */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">
                Report cart ({cart.length})
              </div>
              <div className="flex flex-wrap gap-1 mb-2 min-h-6">
                {cart.length === 0 && <span className="text-[10px] text-muted-foreground">No entries yet. Run a calculation and press Add to report cart.</span>}
                {cart.map((e) => (
                  <Badge key={e.key} variant="secondary" className="text-[10px] gap-1 max-w-full">
                    <span className="truncate max-w-40" title={e.display ?? e.name}>
                      {e.calculator === 'analyze-file' ? e.name : e.calculator}
                    </span>
                    <button
                      onClick={() => setCart((c) => c.filter((x) => x.key !== e.key))}
                      className="hover:text-red-600"
                      aria-label="Remove from report cart"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={generateReport} disabled={reportBusy || cart.length === 0}>
                  <Download className="h-3.5 w-3.5 mr-1" /> {reportBusy ? 'Generating...' : 'Generate report'}
                </Button>
                {cart.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => setCart([])} disabled={reportBusy}>
                    <Trash2 className="h-3.5 w-3.5 mr-1" /> Clear
                  </Button>
                )}
              </div>
              {reportMsg && <div className="text-[10px] text-muted-foreground mt-1">{reportMsg}</div>}
              <div className="text-[10px] text-muted-foreground mt-1">
                Downloads <span className="font-mono">earth-commons-calculation-report.md</span> (Markdown, built server-side).
              </div>
            </div>

            <Separator />

            {/* file analyzer */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">File analyzer (CSV or GeoJSON, max 2 MB)</div>
              <div
                className={`border border-dashed rounded p-3 text-center text-xs transition-colors ${
                  dragOver ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/40'
                }`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOver(false)
                  onPickFile(e.dataTransfer.files?.[0])
                }}
              >
                <Upload className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
                <div className="text-muted-foreground">Drop a .csv / .geojson / .json file here</div>
                <Button size="sm" variant="outline" className="mt-2" onClick={() => fileInputRef.current?.click()} disabled={fileBusy}>
                  {fileBusy ? 'Analyzing...' : 'Choose file'}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.geojson,.json,.txt,text/csv,application/json"
                  className="hidden"
                  onChange={(e) => {
                    onPickFile(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </div>
              {fileError && (
                <div className="mt-2 text-[11px] text-red-600 dark:text-red-400 border border-red-300 dark:border-red-800 rounded p-2 flex gap-1">
                  <FileWarning className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span className="font-mono">{fileError}</span>
                </div>
              )}
              {fileStats && (
                <div className="mt-2 space-y-2">
                  <div className="flex items-center gap-1">
                    <Badge variant="outline" className="text-[10px]">
                      {fileStats.kind}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground font-mono truncate" title={fileStats.filename}>
                      {fileStats.filename}
                    </span>
                    <span className="text-[10px] text-muted-foreground tnum">{fmt(fileStats.bytes / 1024)} KB</span>
                  </div>
                  <div className="overflow-x-auto scroll-slim">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-[10px]">Metric</TableHead>
                          <TableHead className="text-[10px]">Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {fileStats.kind === 'geojson' ? (
                          <>
                            <StatRow label="feature count" value={fmt(Number(fileStats.summary.featureCount))} />
                            <StatRow
                              label="geometry types"
                              value={Object.entries((fileStats.summary.geometryTypeCounts as Record<string, number>) ?? {})
                                .map(([k, v]) => `${k}: ${v}`)
                                .join(', ')}
                            />
                            <StatRow label="position count" value={fmt(Number(fileStats.summary.positionCount))} />
                            <StatRow
                              label="bbox (minLon, minLat, maxLon, maxLat)"
                              value={fileStats.summary.bbox ? (fileStats.summary.bbox as number[]).map((x) => fmt(x)).join(', ') : 'none'}
                            />
                            <StatRow label="total line length (km)" value={fmt(Number(fileStats.summary.totalLineLengthKm))} />
                            <StatRow label="total polygon area (km2)" value={fmt(Number(fileStats.summary.totalPolygonAreaKm2))} />
                            <StatRow label="invalid coordinates" value={fmt(Number(fileStats.summary.invalidCoordinateCount))} />
                          </>
                        ) : (
                          <>
                            <StatRow label="row count" value={fmt(Number(fileStats.summary.rowCount))} />
                            <StatRow label="column count" value={fmt(Number(fileStats.summary.columnCount))} />
                            <StatRow label="numeric columns" value={fmt(Number(fileStats.summary.numericColumnCount))} />
                          </>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  {fileStats.kind === 'csv' && (
                    <div className="overflow-x-auto scroll-slim">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-[10px]">Column</TableHead>
                            <TableHead className="text-[10px]">Type</TableHead>
                            <TableHead className="text-[10px]">Min</TableHead>
                            <TableHead className="text-[10px]">Max</TableHead>
                            <TableHead className="text-[10px]">Mean</TableHead>
                            <TableHead className="text-[10px]">Empty</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {((fileStats.summary.columns as CsvColumn[]) ?? []).map((col, i) => (
                            <TableRow key={i}>
                              <TableCell className="text-[10px] font-mono max-w-32 truncate" title={col.name}>
                                {col.name}
                              </TableCell>
                              <TableCell className="text-[10px]">
                                {col.numeric ? <Badge variant="outline" className="text-[9px] px-1">numeric</Badge> : <Badge variant="secondary" className="text-[9px] px-1">text</Badge>}
                              </TableCell>
                              <TableCell className="tnum text-[10px]">{col.numeric && col.min !== undefined ? fmt(col.min) : '-'}</TableCell>
                              <TableCell className="tnum text-[10px]">{col.numeric && col.max !== undefined ? fmt(col.max) : '-'}</TableCell>
                              <TableCell className="tnum text-[10px]">{col.numeric && col.mean !== undefined ? fmt(col.mean) : '-'}</TableCell>
                              <TableCell className="tnum text-[10px]">{fmt(col.emptyCount)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                  {fileStats.warnings.length > 0 && (
                    <div className="text-[10px] text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-800 rounded p-2 space-y-0.5">
                      {fileStats.warnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  )}
                  <Button size="sm" variant="outline" onClick={addFileToReport}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add file stats to report cart
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <TableRow>
      <TableCell className="text-[10px] text-muted-foreground">{label}</TableCell>
      <TableCell className="tnum text-[11px]">{value}</TableCell>
    </TableRow>
  )
}
