# EARTH COMMONS — Access Checklist (fill this in and send back)

> **UPDATE:** First batch of credentials received, verified and stored in `.env.local`.
> Current status + remaining items + exact guides now live in `EARTH-COMMONS-CREDENTIALS.md` (single source of truth).

Everything below has a free tier. Total launch cost: **$0/month**.
Free-tier numbers marked "(verify)" change often — confirm at signup. All were last verified 2026-11-20 in the research.

**Security rule:** Anon/public keys are safe to paste. Secrets (service_role, PAT, API keys) — paste them here only, or better: add them yourself to Vercel → Settings → Environment Variables using the exact names below. I will create `.env.local` from whatever you paste.

---

## TIER A — REQUIRED (I need these before real building starts)

### A1. Supabase — Database + Auth + Storage (PRIMARY datastore)
- Link: https://supabase.com
- Steps: Sign up → New project → name `earth-commons` → Region: **Mumbai (ap-south-1)** (closest to you) → set and SAVE a strong DB password.
- Then: Project Settings → API → copy **Project URL**, **anon public key**, **service_role key** (secret).
- Then: Project Settings → Database → Connection string → copy BOTH:
  - **Transaction pooler** URI (port 6543) → this is `DATABASE_URL`
  - **Direct connection** URI (port 5432) → this is `DIRECT_URL`
- Free tier (verify): 500 MB DB, 50k monthly active users, auth + storage bundled, projects pause after inactivity.

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=
DIRECT_URL=
```

### A2. GitHub — source control + login
- Link: https://github.com/new → create EMPTY repo named `earth-commons` (Private recommended, no README).
- Repo URL to give me:
- Then a Personal Access Token so I can push code: https://github.com/settings/personal-access-tokens → **Generate new token → Fine-grained** → Only select the `earth-commons` repo → Repository permissions: **Contents: Read and write** → Expiration: 30 days → paste the token.

```
GITHUB_REPO_URL=
GITHUB_PAT=
```

### A3. Vercel — hosting + compute (free)
- Link: https://vercel.com → Sign up **with GitHub**.
- You do not need to give me anything except confirmation. When the repo has code, you click: Add New → Project → Import `earth-commons` → paste env vars (I will give you the exact final list) → Deploy.
- Free Hobby tier (verify): personal use, generous function limits.

### A4. One LLM API key — powers Earth Intelligence in PRODUCTION
In this sandbox the AI already works with zero config. On Vercel we need one key. **Pick ONE:**

| Option | Link | Notes |
|---|---|---|
| **Z.ai API key (preferred — same engine as this sandbox)** | https://platform.z.ai | Create API key (verify free grant) |
| Google AI Studio (Gemini) | https://aistudio.google.com/apikey | Free tier |
| Groq | https://console.groq.com | Free tier, fast |
| OpenRouter | https://openrouter.ai/keys | Free models available |

```
AI_PROVIDER=            # zai | google | groq | openrouter
AI_API_KEY=
```

### A5. NextAuth secrets — I generate these myself, you do nothing
`NEXTAUTH_URL` and `NEXTAUTH_SECRET` will be created by me. Noted here only for completeness.

---

## TIER B — RECOMMENDED, ALL FREE (unlock specific real features; get these after Tier A)

### B1. MapTiler — beautiful vector basemaps for MapLibre
- Link: https://www.maptiler.com → Sign up → Account → Keys → copy key.
- Free tier (verify): ~100k map loads/month.

```
NEXT_PUBLIC_MAPTILER_KEY=
```

### B2. Cesium ion — 3D globe terrain + buildings for Earth 3D
- Link: https://ion.cesium.com → Sign up → Access Tokens → copy default token.
- Free tier (verify): global terrain + OSM Buildings for CesiumJS apps. Without it, Earth 3D falls back to a lighter globe — platform still works.

```
NEXT_PUBLIC_CESIUM_ION_TOKEN=
```

### B3. NASA Earthdata Login — Landsat/CMR dataset search
- Link: https://urs.earthdata.nasa.gov → Register → after login, generate a token in your profile.
- (NASA GIBS tile layers already work keyless — this adds the full dataset search API.)

```
EARTHDATA_TOKEN=
```

### B4. OpenWeatherMap — live weather layers on the map
- Link: https://openweathermap.org/api → Sign up → API keys tab.
- Free tier (verify): current weather + maps tiles.

```
OPENWEATHER_API_KEY=
```

### B5. GeoNames — global place/gazetteer search
- Link: https://www.geonames.org → register → **confirm via the email they send (required to activate web services)** → give me your username.

```
GEONAMES_USERNAME=
```

### B6. Copernicus Data Space — Sentinel-1/2 satellite data (guided setup later)
- Link: https://dataspace.copernicus.eu → register now (free). OAuth client setup I will walk you through when we build the satellite module.

---

## TIER C — LATER, WHEN WE SCALE (do not get these now)

| Service | Link | Purpose | When |
|---|---|---|---|
| Upstash Redis | https://upstash.com | Cache, rate limits, job queue | P6+ |
| Resend | https://resend.com | Email (magic links, notifications) — needs a domain | After domain |
| Cloudflare R2 | https://dash.cloudflare.com | Big object storage beyond Supabase free | P12+ |
| Mapillary | https://www.mapillary.com | Street-level imagery | Optional |
| Thunderforest | https://www.thunderforest.com | Extra basemap styles | Optional |
| Google Cloud OAuth | https://console.cloud.google.com → OAuth client ID | Google sign-in (optional if using email + GitHub) | P2 |
| GitHub OAuth App | https://github.com/settings/developers | GitHub sign-in (optional) | P2 |

Note: OAuth login (Google/GitHub) is optional — I will ship email/demo auth first, and we can add OAuth clients any time.

---

## ZERO-KEY SOURCES (no account needed — I use these immediately)

- OpenStreetMap tiles + Overpass + Nominatim — https://www.openstreetmap.org (usage policies respected, attribution shown)
- NASA GIBS satellite tiles — https://gibs.earthdata.nasa.gov
- Natural Earth data (public domain, bundled) — https://www.naturalearthdata.com
- WorldClim — https://www.worldclim.org
- WorldPop — https://www.worldpop.org
- Humanitarian Data Exchange — https://data.humdata.org
- OpenHistoricalMap — https://www.openhistoricalmap.org

---

## WHAT TO SEND ME (copy, fill, paste back)

```
# Tier A
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=
DIRECT_URL=
GITHUB_REPO_URL=
GITHUB_PAT=
AI_PROVIDER=
AI_API_KEY=
VERCEL_READY=yes/no

# Tier B (optional now, fine to send later)
MAPTILER_KEY=
CESIUM_ION_TOKEN=
EARTHDATA_TOKEN=
OPENWEATHER_API_KEY=
GEONAMES_USERNAME=
```

You can also send Tier B items later, one at a time — each one instantly upgrades a feature the moment I receive it.
