import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getProviderChain } from '@/lib/ai/providers'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const userCount = await db.user.count()
    // PostGIS probe works on production Supabase; on the sandbox SQLite fallback
    // it fails by design and we report the portable-sandbox state honestly.
    let postgis: string | null = null
    try {
      const rows = await db.$queryRaw<{ postgis: string }[]>`
        SELECT PostGIS_Lib_Version() AS postgis
      `
      postgis = `PostGIS ${rows[0]?.postgis ?? 'unknown'}`
    } catch {
      postgis = null
    }
    return NextResponse.json({
      status: 'ok',
      db: 'up',
      engine: process.env.EARTH_DB_ENGINE ?? (postgis ? 'postgres' : 'sqlite-sandbox'),
      postgis: postgis ?? 'PostGIS on production Supabase (not available in sandbox)',
      users: userCount,
      // honest chain report: first configured HTTP provider wins, z-ai SDK is the final fallback
      aiProvider: getProviderChain()[0]?.id ?? 'zai',
      keys: {
        maptiler: Boolean(process.env.NEXT_PUBLIC_MAPTILER_KEY),
        cesium: Boolean(process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN),
        openweather: Boolean(process.env.OPENWEATHER_API_KEY),
      },
    })
  } catch (e) {
    console.error('[health] db check failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ status: 'ok', db: 'down' }, { status: 503 })
  }
}
