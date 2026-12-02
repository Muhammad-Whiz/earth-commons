# EARTH COMMONS — Licensing & Compliance Register

Version 1.0 | 2026-11-20 | **Position: EARTH COMMONS application code is proprietary.** Open-source components are used under their own licences; open datasets under their own terms. This register is the compliance backbone; items flagged **legal review** require counsel sign-off before commercial launch.

## 1. Licence Classes & How EC Uses Each

| Pattern | Definition | EC policy |
|---|---|---|
| Library use (MIT/BSD/Apache) | Permissive | Use freely; keep notices; document in SBOM |
| Server-side tool execution (GPL, e.g., GRASS) | Copyleft on derived works | Execute as separate process/container; no source linkage; **legal review** to document rationale (common industry practice; GPL FAQ distinction between aggregation & derivative) |
| Database accessed via protocol (GPL PostGIS) | Server separate from client | Officially safe: PostGIS FAQ states apps using it via SQL are not forced to GPL (V) |
| Network copyleft (AGPL, e.g., ODM) | Copyleft over network use | **Do not embed/fork**; BYO external endpoint only |
| Data ODbL | Share-alike on derived **databases** | Deriving our own boundary DB from OSM triggers ODbL on that DB; publishing derived DBs must comply. Keep provenance per-layer |
| Data CC-BY / CC0 | Attribution / none | Ideal for EC; attribution auto-appended |
| Data NC (e.g., GADM, some archives) | Non-commercial only | **Blocked from commercial paths**; gated behind explicit permission workflows |
| Tile/HTML "free" services | Terms-of-service limits | Treat as paid services with quotas; never scrape |

## 2. Software Dependency Register (build-time)

| Component | Licence | Commercial OK | Attribution | Notes |
|---|---|---|---|---|
| MapLibre GL JS | BSD-3 | Yes | Yes (docs) | 2D engine |
| CesiumJS | Apache-2.0 | Yes (V: "free for both commercial and non-commercial use") | Yes | 3D engine; ion assets = separate paid service |
| GDAL | MIT/X11 | Yes | notices | ingest backbone |
| Rasterio / GeoPandas / numpy / scipy | BSD/Apache/MIT family | Yes | notices | worker stack |
| scikit-learn | BSD-3 | Yes | notices | ML |
| PyTorch | BSD-3 | Yes | notices | optional |
| GRASS GIS | GPL (v2+) | Subprocess only | notices | **legal review** |
| SAGA | GPL/LGPL mix | Subprocess only | notices | optional provider |
| OTB | Apache-2.0 (since 6.0, V) | Yes | notices | RS toolkit |
| WhiteboxTools | Open-core + paid Pro tiers (V) | Open Core: per current terms (verify per release); Pro: paid | per terms | optional; budget if adopted |
| TiTiler | MIT | Yes | notices | dynamic tiles |
| QGIS/GeoNode/GeoServer/QField/ODM | GPL/AGPL family | Do not fork into EC | — | inspiration only; GeoServer optional external service (GPL server-side pattern) |
| Kepler.gl | MIT (V) | Yes | notices | optional embed |
| OSM data | ODbL | Yes w/ share-alike | "© OpenStreetMap contributors" | derived-DB obligations tracked |
| Tasking Manager (HOT) | BSD-2 (V org listing) | pattern reference | — | interoperate, don't fork |

## 3. Dataset Licence Register (display in product UI automatically)

| Dataset | Licence | Commercial | Redistribution | EC usage |
|---|---|---|---|---|
| Sentinel-1/2/3/5P | Copernicus open (V) | Yes | Yes | full |
| Landsat | USGS PD (P) | Yes | Yes | full |
| ERA5/CDS | Copernicus licence → CC-BY (V) | Yes | Yes | full |
| WorldPop | CC-BY 4.0 (V) | Yes | Yes | full |
| GFW | CC-BY 4.0 (V portal) | Yes | Yes | display + derived stats |
| ESA WorldCover | CC-BY 4.0 (V) | Yes | Yes | full |
| GHSL | JRC open (verify text) | Yes | per text | full |
| OSM | ODbL 1.0 | Yes + share-alike | derivative DB obligations | basemap-derived layers |
| Overture buildings | ODbL-class (V pages) | Yes + share-alike | same | buildings layers |
| MS Buildings | ODbL (V) | Yes + share-alike | same | alternative source |
| Natural Earth | PD | Yes | Yes | full |
| GeoNames | CC-BY 4.0 | Yes | Yes | gazetteer |
| GADM | **non-commercial (V)** | **No** (permission needed) | No | blocked |
| NASA GIBS/CMR | NASA open | Yes | Yes | live layers |
| USGS quake/TNM | PD-class (verify per product) | Yes | Yes | hazards |
| WDPA | restricted redistribution (verify) | display only | No | display via API |
| David Rumsey items | per-item (many NC) (U per item) | per item | per item | Time Machine gated |
| LoC maps | per item, many PD (verify) | per item | per item | PD subset adopted |
| CMIP6 | model output licences per ESGF (verify) | research-first | per dataset | Futures (research framing) |
| EM-DAT | free non-commercial (verify) | No | No | display-only panels |
| Kaggle-hosted sets | per dataset | per dataset | per dataset | teaching index only |

## 4. Ownership Boundaries

| Asset class | Owner | Licence handling |
|---|---|---|
| EC application code | EC (proprietary, all rights reserved) | EULA + ToS govern users |
| User-uploaded datasets | User (licence declared at upload) | stored per terms; delete on request |
| User-created projects/maps/notes | User (portable export) | EC stores to operate service |
| Derived catalogues (e.g., OSM-derived tiles) | EC must comply with ODbL for that DB | publish attributions; share-alike where triggered |
| Community-contributed datasets | Contributor + declared licence | review gate before platform-wide exposure |

## 5. EULA / ToS / Policy Set (drafting checklist)
1. Master EULA (proprietary licence grant, restrictions, no-source, third-party components appendix).
2. Terms of Service (accounts, quotas, fair use, content licence grants by users, AI usage terms).
3. Privacy Policy (GDPR-class rights, data retention table from `10_SECURITY...`).
4. Acceptable Use (no scraping, no tile abuse, no illegal content, attribution integrity).
5. AI Addendum (grounding, no professional advice, logging, opt-outs).
6. Scientific Claims Disclaimer (model outputs/scenarios/reconstructions labelling).
7. Attribution Manifest (auto-generated from connector metadata, printed on every export).
8. Trademark policy (EC marks; do not use member/partner marks without agreement).
Items 1–3 and the GPL-subprocess rationale → **external legal review required**.

## 6. Compliance Matrix (dependency × obligation × evidence)
Maintained as CI artifact: SBOM + licence scan + dataset manifest checksummed per release; any new dependency without an entry in this register fails CI. Attribution strings render automatically on maps/exports.
