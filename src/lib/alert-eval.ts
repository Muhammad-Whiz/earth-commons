import { db } from '@/lib/db'
import { sendPushToUser, pushVapidStatus } from './push-send'

/**
 * V3 Phase 9: alert rules evaluation engine.
 *
 * Evaluates every active AlertRule against the real feeds the platform
 * already consumes (USGS + GDACS via /api/watch/events, NOAA NHC storms via
 * /api/watch/storms, GloFAS flood flags via /api/watch/flood). Runs inside
 * the cron refresh loop and on demand from the Watch panel.
 *
 * Honesty rules baked in:
 * - Triggers store a verbatim snapshot of the feed values that fired the rule.
 * - The unique (ruleId, itemKey) index is the dedup: one trigger per rule per
 *   feed item ever, so repeated evaluations never spam.
 * - At most one digest push per user per evaluation run, even when several
 *   rules fired.
 * - Upstream feed errors are surfaced verbatim in the summary; a failed feed
 *   never produces a fake "no alerts" conclusion beyond its own scope.
 */

export interface EvalSummary {
  ranAt: string
  trigger: string
  scope: 'all' | 'user'
  rulesEvaluated: number
  rulesTriggered: number
  triggersCreated: number
  usersNotified: number
  pushesSent: number
  pushFailed: number
  feedItemsConsidered: number
  floodPointsChecked: number
  pushConfigured: boolean
  pushMissing: string[]
  sourceErrors: string[]
  errors: string[]
}

interface FeedItem {
  itemKey: string
  source: 'usgs' | 'gdacs' | 'storms'
  kind: string
  title: string
  lat: number
  lon: number
  magnitude?: number | null
  alertLevel?: string | null
  intensityKt?: number | null
  classification?: string | null
  timeIso?: string | null
  url?: string | null
  severityText?: string | null
  country?: string | null
}

interface ParsedRule {
  id: string
  userId: string
  name: string
  kinds: string[]
  minMagnitude: number | null
  stormWindKt: number | null
  alertLevels: string[]
  watchLat: number | null
  watchLon: number | null
  radiusKm: number | null
  floodFlagged: boolean
}

function fetchWithTimeout(url: string, ms = 15_000, headers?: Record<string, string>) {
  const c = new AbortController()
  const timer = setTimeout(() => c.abort(), ms)
  return fetch(url, { signal: c.signal, cache: 'no-store', headers }).finally(() => clearTimeout(timer))
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 2 * R * Math.asin(Math.sqrt(a))
}

function parseJsonArray(v: string | null | undefined): string[] {
  if (!v) return []
  try {
    const p = JSON.parse(v)
    return Array.isArray(p) ? p.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function toFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

async function fetchEventItems(origin: string): Promise<{ items: FeedItem[]; errors: string[] }> {
  const errors: string[] = []
  try {
    const res = await fetchWithTimeout(`${origin}/api/watch/events`)
    if (!res.ok) throw new Error(`watch/events HTTP ${res.status}`)
    const body = (await res.json()) as { items?: unknown[]; error?: string }
    if (body.error) errors.push(`watch/events: ${body.error}`)
    const items: FeedItem[] = []
    for (const raw of body.items ?? []) {
      const it = raw as Record<string, unknown>
      const lat = toFinite(it.lat)
      const lon = toFinite(it.lon)
      const kind = typeof it.kind === 'string' ? it.kind : ''
      const id = typeof it.id === 'string' ? it.id : ''
      if (lat === null || lon === null || !kind || !id) continue
      items.push({
        itemKey: `${kind === 'earthquake' ? 'usgs' : 'gdacs'}:${id}`,
        source: kind === 'earthquake' ? 'usgs' : 'gdacs',
        kind,
        title: typeof it.title === 'string' && it.title ? it.title : 'Unnamed event',
        lat,
        lon,
        magnitude: toFinite(it.magnitude),
        alertLevel: typeof it.alertLevel === 'string' ? it.alertLevel.toUpperCase() : null,
        timeIso: typeof it.time === 'number' ? new Date(it.time).toISOString() : null,
        url: typeof it.url === 'string' ? it.url : null,
        severityText: typeof it.severityText === 'string' ? it.severityText : null,
        country: typeof it.country === 'string' ? it.country : null,
      })
    }
    return { items, errors }
  } catch (e) {
    errors.push(`watch/events: ${e instanceof Error ? e.message : String(e)}`)
    return { items: [], errors }
  }
}

async function fetchStormItems(origin: string): Promise<{ items: FeedItem[]; errors: string[] }> {
  const errors: string[] = []
  try {
    const res = await fetchWithTimeout(`${origin}/api/watch/storms`)
    if (!res.ok) throw new Error(`watch/storms HTTP ${res.status}`)
    const body = (await res.json()) as {
      features?: { geometry?: { coordinates?: [number, number] }; properties?: Record<string, unknown> }[]
      error?: string
    }
    if (body.error) errors.push(`watch/storms: ${body.error}`)
    const items: FeedItem[] = []
    for (const f of body.features ?? []) {
      const p = f.properties ?? {}
      const coord = f.geometry?.coordinates
      const lon = coord?.[0]
      const lat = coord?.[1]
      const id = typeof p.id === 'string' ? p.id : ''
      if (typeof lat !== 'number' || typeof lon !== 'number' || !id) continue
      items.push({
        itemKey: `storms:${id}`,
        source: 'storms',
        kind: 'cyclone',
        title: typeof p.name === 'string' && p.name ? `Tropical cyclone ${p.name}` : 'Tropical cyclone',
        lat,
        lon,
        intensityKt: toFinite(p.intensityKt),
        classification: typeof p.classification === 'string' ? p.classification : null,
        timeIso: typeof p.lastUpdate === 'string' ? p.lastUpdate : null,
        url: typeof p.url === 'string' ? p.url : null,
      })
    }
    return { items, errors }
  } catch (e) {
    errors.push(`watch/storms: ${e instanceof Error ? e.message : String(e)}`)
    return { items: [], errors }
  }
}

async function fetchFloodFlag(
  origin: string,
  lat: number,
  lon: number,
): Promise<{ flaggedDays: string[]; discharges: string[]; noRiverData: boolean; error: string | null }> {
  try {
    const res = await fetchWithTimeout(`${origin}/api/watch/flood?lat=${lat}&lon=${lon}`)
    if (!res.ok) throw new Error(`watch/flood HTTP ${res.status}`)
    const body = (await res.json()) as {
      daily?: { date: string; discharge: number | null }[]
      flaggedDays?: number[]
      noRiverData?: boolean
      error?: string
    }
    if (body.error) return { flaggedDays: [], discharges: [], noRiverData: false, error: body.error }
    const daily = body.daily ?? []
    const flaggedDays = (body.flaggedDays ?? []).filter((i) => i >= 0 && i < daily.length).map((i) => daily[i].date)
    const discharges = (body.flaggedDays ?? [])
      .filter((i) => i >= 0 && i < daily.length)
      .map((i) => `${daily[i].date}: ${daily[i].discharge ?? 'null'} m3/s`)
    return { flaggedDays, discharges, noRiverData: body.noRiverData === true, error: null }
  } catch (e) {
    return { flaggedDays: [], discharges: [], noRiverData: false, error: e instanceof Error ? e.message : String(e) }
  }
}

function ruleMatchesItem(rule: ParsedRule, item: FeedItem): boolean {
  // kinds filter: empty list = every kind
  if (rule.kinds.length > 0 && !rule.kinds.includes(item.kind)) return false
  // earthquake magnitude threshold: applies only to earthquakes, other kinds pass
  if (rule.minMagnitude !== null && item.kind === 'earthquake') {
    if (item.magnitude === null || item.magnitude === undefined || item.magnitude < rule.minMagnitude) return false
  }
  // cyclone wind threshold: applies only to storm-feed items, others pass
  if (rule.stormWindKt !== null && item.source === 'storms') {
    if (item.intensityKt === null || item.intensityKt === undefined || item.intensityKt < rule.stormWindKt) return false
  }
  // GDACS alert level filter: items without a level (USGS quakes) cannot match
  if (rule.alertLevels.length > 0) {
    if (!item.alertLevel || !rule.alertLevels.includes(item.alertLevel)) return false
  }
  // geo radius filter
  if (rule.watchLat !== null && rule.watchLon !== null && rule.radiusKm !== null) {
    if (haversineKm(rule.watchLat, rule.watchLon, item.lat, item.lon) > rule.radiusKm) return false
  }
  return true
}

async function loadRules(userId?: string): Promise<ParsedRule[]> {
  const rows = await db.alertRule.findMany({
    where: { paused: false, ...(userId ? { userId } : {}) },
  })
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    name: r.name,
    kinds: parseJsonArray(r.kinds),
    minMagnitude: r.minMagnitude ?? null,
    stormWindKt: r.stormWindKt ?? null,
    alertLevels: parseJsonArray(r.alertLevels).map((s) => s.toUpperCase()),
    watchLat: r.watchLat ?? null,
    watchLon: r.watchLon ?? null,
    radiusKm: r.radiusKm ?? null,
    floodFlagged: r.floodFlagged,
  }))
}

function isUniqueViolation(err: unknown): boolean {
  return Boolean(err) && typeof err === 'object' && (err as { code?: string }).code === 'P2002'
}

/**
 * Evaluate alert rules. scope 'all' (cron/admin) or 'user' (one owner).
 * origin: the app's own base URL for self-fetching the live feeds.
 */
export async function evaluateAlertRules(
  origin: string,
  opts: { trigger: string; userId?: string },
): Promise<EvalSummary> {
  const summary: EvalSummary = {
    ranAt: new Date().toISOString(),
    trigger: opts.trigger,
    scope: opts.userId ? 'user' : 'all',
    rulesEvaluated: 0,
    rulesTriggered: 0,
    triggersCreated: 0,
    usersNotified: 0,
    pushesSent: 0,
    pushFailed: 0,
    feedItemsConsidered: 0,
    floodPointsChecked: 0,
    pushConfigured: pushVapidStatus().configured,
    pushMissing: pushVapidStatus().missing,
    sourceErrors: [],
    errors: [],
  }

  const rules = await loadRules(opts.userId)
  summary.rulesEvaluated = rules.length
  if (rules.length === 0) return summary

  const needsStorms = rules.some((r) => r.stormWindKt !== null || r.kinds.length === 0 || r.kinds.includes('cyclone'))
  const floodRules = rules.filter((r) => r.floodFlagged && r.watchLat !== null && r.watchLon !== null)

  const [events, storms] = await Promise.all([
    fetchEventItems(origin),
    needsStorms ? fetchStormItems(origin) : Promise.resolve({ items: [] as FeedItem[], errors: [] as string[] }),
  ])
  summary.sourceErrors.push(...events.errors, ...storms.errors)

  const candidates = [...events.items, ...storms.items]
  summary.feedItemsConsidered = candidates.length

  // per-user digest of fresh triggers for the push step
  const freshByUser = new Map<string, { ruleName: string; title: string; url: string | null }[]>()

  const floodCache = new Map<string, Awaited<ReturnType<typeof fetchFloodFlag>>>()
  const today = new Date().toISOString().slice(0, 10)

  for (const rule of rules) {
    let ruleGotNew = false
    // feed items (USGS/GDACS/NOAA storms)
    for (const item of candidates) {
      if (!ruleMatchesItem(rule, item)) continue
      const detail = {
        rule: rule.name,
        source: item.source,
        kind: item.kind,
        title: item.title,
        lat: item.lat,
        lon: item.lon,
        magnitude: item.magnitude ?? null,
        alertLevel: item.alertLevel ?? null,
        intensityKt: item.intensityKt ?? null,
        classification: item.classification ?? null,
        severityText: item.severityText ?? null,
        time: item.timeIso ?? null,
        url: item.url ?? null,
        country: item.country ?? null,
        evaluatedAt: summary.ranAt,
      }
      try {
        await db.alertTrigger.create({
          data: {
            ruleId: rule.id,
            itemKey: item.itemKey,
            source: item.source,
            kind: item.kind,
            title: item.title.slice(0, 200),
            detail: JSON.stringify(detail).slice(0, 4000),
          },
        })
        summary.triggersCreated += 1
        ruleGotNew = true
        const list = freshByUser.get(rule.userId) ?? []
        list.push({ ruleName: rule.name, title: item.title, url: item.url ?? null })
        freshByUser.set(rule.userId, list)
      } catch (err) {
        if (!isUniqueViolation(err)) {
          summary.errors.push(`trigger ${rule.id}/${item.itemKey}: ${err instanceof Error ? err.message : String(err)}`)
        }
        // unique violation = this rule already fired for this item, skip silently
      }
    }
    // GloFAS flagged discharge at the rule watch point
    if (rule.floodFlagged && rule.watchLat !== null && rule.watchLon !== null) {
      const key = `${rule.watchLat.toFixed(3)},${rule.watchLon.toFixed(3)}`
      let flood = floodCache.get(key)
      if (!flood) {
        flood = await fetchFloodFlag(origin, rule.watchLat, rule.watchLon)
        floodCache.set(key, flood)
        summary.floodPointsChecked += 1
        if (flood.error) summary.sourceErrors.push(`watch/flood ${key}: ${flood.error}`)
      }
      if (flood.flaggedDays.length > 0 && !flood.noRiverData) {
        const itemKey = `glofas:${key}:${today}`
        const detail = {
          rule: rule.name,
          source: 'glofas',
          kind: 'flood',
          title: `GloFAS flagged river discharge at ${key}`,
          watchPoint: key,
          flaggedDays: flood.flaggedDays,
          flaggedDischarges: flood.discharges,
          note: 'Discharge above 1.3x the ensemble mean on at least one day of the 30-day outlook.',
          evaluatedAt: summary.ranAt,
        }
        try {
          await db.alertTrigger.create({
            data: {
              ruleId: rule.id,
              itemKey,
              source: 'glofas',
              kind: 'flood',
              title: detail.title.slice(0, 200),
              detail: JSON.stringify(detail).slice(0, 4000),
            },
          })
          summary.triggersCreated += 1
          ruleGotNew = true
          const list = freshByUser.get(rule.userId) ?? []
          list.push({ ruleName: rule.name, title: detail.title, url: null })
          freshByUser.set(rule.userId, list)
        } catch (err) {
          if (!isUniqueViolation(err)) {
            summary.errors.push(`trigger ${rule.id}/${itemKey}: ${err instanceof Error ? err.message : String(err)}`)
          }
        }
      }
    }
    if (ruleGotNew) {
      summary.rulesTriggered += 1
      await db.alertRule.update({ where: { id: rule.id }, data: { lastTriggeredAt: new Date() } }).catch(() => {})
    }
  }

  // one digest push per user per run
  const vapid = pushVapidStatus()
  if (freshByUser.size > 0 && vapid.configured) {
    for (const [userId, fresh] of freshByUser) {
      const n = fresh.length
      const head = fresh.slice(0, 2).map((f) => f.title).join('; ')
      const body = (n > 2 ? `${head} +${n - 2} more` : head).slice(0, 280) || `${n} new alert matches`
      const push = await sendPushToUser(userId, {
        title: `EARTH COMMONS: ${n} new alert match${n === 1 ? '' : 'es'}`,
        body,
        url: '/',
        tag: 'ec-alert-rules',
      })
      summary.pushesSent += push.sent
      summary.pushFailed += push.failed
      if (push.error) summary.errors.push(`push: ${push.error}`)
      if (push.sent > 0) {
        summary.usersNotified += 1
        await db.alertTrigger.updateMany({
          where: { rule: { userId }, pushedAt: null },
          data: { pushedAt: new Date() },
        }).catch(() => {})
      }
    }
  }

  return summary
}
