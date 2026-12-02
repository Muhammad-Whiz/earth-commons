#!/usr/bin/env python3
"""EARTH COMMONS - The Future of Geographic Intelligence.
Body PDF generator (ReportLab, Report pipeline). Cover generated separately via
html2poster.js and merged with pypdf afterwards (see build.sh)."""
import os, re, sys, hashlib

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)  # /home/z/my-project
SKILL_SCRIPTS = os.path.join(ROOT, 'skills', 'pdf', 'scripts')
sys.path.insert(0, SKILL_SCRIPTS)

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_JUSTIFY
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
                                PageBreak, CondPageBreak, KeepTogether, Image, HRFlowable)
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.pdfmetrics import registerFontFamily

# ------------------------------------------------------------------ fonts
FONT_DIR = '/usr/share/fonts'
pdfmetrics.registerFont(TTFont('FreeSerif', f'{FONT_DIR}/truetype/freefont/FreeSerif.ttf'))
pdfmetrics.registerFont(TTFont('FreeSerif-Bold', f'{FONT_DIR}/truetype/freefont/FreeSerifBold.ttf'))
pdfmetrics.registerFont(TTFont('FreeSerif-Italic', f'{FONT_DIR}/truetype/freefont/FreeSerifItalic.ttf'))
pdfmetrics.registerFont(TTFont('FreeSerif-BoldItalic', f'{FONT_DIR}/truetype/freefont/FreeSerifBoldItalic.ttf'))
pdfmetrics.registerFont(TTFont('NotoSerifSC', f'{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Regular.ttf'))
pdfmetrics.registerFont(TTFont('NotoSerifSC-Bold', f'{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Bold.ttf'))
pdfmetrics.registerFont(TTFont('DejaVuSans', f'{FONT_DIR}/truetype/dejavu/DejaVuSansMono.ttf'))
registerFontFamily('FreeSerif', normal='FreeSerif', bold='FreeSerif-Bold',
                   italic='FreeSerif-Italic', boldItalic='FreeSerif-BoldItalic')
registerFontFamily('NotoSerifSC', normal='NotoSerifSC', bold='NotoSerifSC-Bold')
registerFontFamily('DejaVuSans', normal='DejaVuSans', bold='DejaVuSans')

from pdf import install_font_fallback  # noqa: E402
install_font_fallback()

# ------------------------------------------------------- palette (Template 07 body)
PAGE_BG      = colors.HexColor('#f5f8fc')   # XL (unused: white pages)
SECTION_BG   = colors.HexColor('#edf2f9')   # XL
CARD_BG      = colors.HexColor('#e4ecf5')   # L
TABLE_STRIPE = colors.HexColor('#eef3fa')   # L
HEADER_FILL  = colors.HexColor('#1a4a7a')   # M  (table headers, bridges to cover)
BORDER       = colors.HexColor('#c0d0e2')   # S
ACCENT       = colors.HexColor('#2d7ab3')   # XS
TEXT_PRIMARY = colors.HexColor('#142840')
TEXT_MUTED   = colors.HexColor('#5a7a96')
TABLE_HEADER_COLOR = HEADER_FILL
TABLE_ROW_EVEN = colors.white
TABLE_ROW_ODD  = TABLE_STRIPE

# ------------------------------------------------------------------ page geometry
PAGE_W, PAGE_H = A4
M_LEFT = M_RIGHT = 57
M_TOP, M_BOTTOM = 66, 58
AVAIL = PAGE_W - M_LEFT - M_RIGHT  # ~481pt

DOC_TITLE = 'EARTH COMMONS - The Future of Geographic Intelligence'
OUT = os.path.join(BASE, 'body.pdf')

# ------------------------------------------------------------------ styles
S = {}
S['h1'] = ParagraphStyle('H1', fontName='FreeSerif', fontSize=20, leading=26,
                         textColor=HEADER_FILL, spaceBefore=18, spaceAfter=10)
S['h2'] = ParagraphStyle('H2', fontName='FreeSerif', fontSize=14, leading=20,
                         textColor=TEXT_PRIMARY, spaceBefore=14, spaceAfter=6)
S['h3'] = ParagraphStyle('H3', fontName='FreeSerif', fontSize=11.5, leading=16,
                         textColor=TEXT_PRIMARY, spaceBefore=10, spaceAfter=4)
S['body'] = ParagraphStyle('Body', fontName='FreeSerif', fontSize=10.5, leading=16.5,
                           textColor=TEXT_PRIMARY, alignment=TA_JUSTIFY, spaceAfter=8)
S['lead'] = ParagraphStyle('Lead', fontName='FreeSerif-Italic', fontSize=11, leading=17,
                           textColor=TEXT_MUTED, alignment=TA_LEFT, spaceAfter=10)
S['bullet'] = ParagraphStyle('Bullet', fontName='FreeSerif', fontSize=10.5, leading=16,
                             textColor=TEXT_PRIMARY, leftIndent=14, bulletIndent=4, spaceAfter=4)
S['caption'] = ParagraphStyle('Caption', fontName='FreeSerif', fontSize=8.5, leading=12,
                              textColor=TEXT_MUTED, alignment=TA_CENTER, spaceBefore=3, spaceAfter=6)
S['th'] = ParagraphStyle('TH', fontName='FreeSerif', fontSize=8.6, leading=11.5,
                         textColor=colors.white, alignment=TA_LEFT)
S['td'] = ParagraphStyle('TD', fontName='FreeSerif', fontSize=8.6, leading=11.5,
                         textColor=TEXT_PRIMARY, alignment=TA_LEFT)
S['tdc'] = ParagraphStyle('TDC', parent=S['td'], alignment=TA_CENTER)
S['quote'] = ParagraphStyle('Quote', fontName='FreeSerif-Italic', fontSize=10.5, leading=16,
                            textColor=TEXT_PRIMARY, leftIndent=24, spaceAfter=8)
S['stat'] = ParagraphStyle('Stat', fontName='FreeSerif', fontSize=19, leading=23,
                           textColor=ACCENT, alignment=TA_CENTER)
S['statlab'] = ParagraphStyle('StatLab', fontName='FreeSerif', fontSize=8.5, leading=11,
                              textColor=TEXT_MUTED, alignment=TA_CENTER)
S['url'] = ParagraphStyle('URL', fontName='FreeSerif', fontSize=9, leading=13.5,
                          textColor=TEXT_PRIMARY, wordWrap='CJK', leftIndent=18,
                          firstLineIndent=-18, spaceAfter=4, alignment=TA_LEFT)

# ------------------------------------------------------------------ doc template
class TocDocTemplate(SimpleDocTemplate):
    def afterFlowable(self, flowable):
        if hasattr(flowable, 'bookmark_name'):
            level = getattr(flowable, 'bookmark_level', 0)
            text = getattr(flowable, 'bookmark_text', '')
            key = getattr(flowable, 'bookmark_key', '')
            self.notify('TOCEntry', (level, text, self.page, key))

def add_heading(text, style, level=0):
    key = 'h_' + hashlib.md5(text.encode()).hexdigest()[:8]
    p = Paragraph(f'<a name="{key}"/><b>{text}</b>', style)
    p.bookmark_name = key
    p.bookmark_level = level
    p.bookmark_text = text
    p.bookmark_key = key
    return p

def h1(story, text):
    story.append(CondPageBreak(PAGE_H * 0.25))
    story.append(add_heading(text, S['h1'], 0))
    story.append(HRFlowable(width='100%', color=ACCENT, thickness=1.4, spaceBefore=0, spaceAfter=10))

def h2(story, text):
    story.append(add_heading(text, S['h2'], 1))

def body(story, text, style='body'):
    story.append(Paragraph(text, S[style]))

def bullets(story, items):
    for it in items:
        story.append(Paragraph(it, S['bullet'], bulletText='\u2022'))
    story.append(Spacer(1, 6))

def make_table(headers, rows, ratios, font_scale=1.0, header_font=None):
    th = S['th']; td = S['td']; tdc = S['tdc']
    if font_scale != 1.0:
        th = ParagraphStyle('THs', parent=th, fontSize=S['th'].fontSize*font_scale, leading=S['th'].leading*font_scale)
        td = ParagraphStyle('TDs', parent=td, fontSize=S['td'].fontSize*font_scale, leading=S['td'].leading*font_scale)
        tdc = ParagraphStyle('TDCs', parent=tdc, fontSize=S['tdc'].fontSize*font_scale, leading=S['tdc'].leading*font_scale)
    widths = [r * AVAIL for r in ratios]
    assert abs(sum(ratios) - 1.0) < 0.01, 'ratios must sum to 1'
    data = [[Paragraph(f'<b>{h}</b>', th) for h in headers]]
    for row in rows:
        cells = []
        for i, c in enumerate(row):
            stl = tdc if len(row) > 2 and (re.match(r'^[\d\-\.A-E]+$', str(c)) or i == 0 and str(c).isdigit()) else td
            cells.append(Paragraph(str(c), stl))
        data.append(cells)
    t = Table(data, colWidths=widths, hAlign='CENTER', repeatRows=1)
    style = [
        ('BACKGROUND', (0, 0), (-1, 0), TABLE_HEADER_COLOR),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('GRID', (0, 0), (-1, -1), 0.4, BORDER),
        ('LEFTPADDING', (0, 0), (-1, -1), 5),
        ('RIGHTPADDING', (0, 0), (-1, -1), 5),
        ('TOPPADDING', (0, 0), (-1, -1), 3.5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 3.5),
    ]
    for i in range(1, len(data)):
        style.append(('BACKGROUND', (0, i), (-1, i), TABLE_ROW_ODD if i % 2 == 1 else TABLE_ROW_EVEN))
    t.setStyle(TableStyle(style))
    return t

def add_table(story, headers, rows, ratios, caption=None, font_scale=1.0):
    story.append(Spacer(1, 10))
    story.append(make_table(headers, rows, ratios, font_scale))
    if caption:
        story.append(Paragraph(caption, S['caption']))
    story.append(Spacer(1, 10))

def callout_row(story, stats):
    """stats: list of (big, label)"""
    n = len(stats)
    cells = []
    for big, lab in stats:
        inner = Table([[Paragraph(f'<b>{big}</b>', S['stat'])], [Paragraph(lab, S['statlab'])]],
                      colWidths=[(AVAIL - 12 * (n - 1)) / n])
        inner.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, -1), CARD_BG),
            ('BOX', (0, 0), (-1, -1), 1, ACCENT),
            ('TOPPADDING', (0, 0), (-1, 0), 8), ('BOTTOMPADDING', (0, -1), (-1, -1), 8),
            ('TOPPADDING', (0, -1), (-1, -1), 2),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ]))
        cells.append(inner)
    outer = Table([cells], colWidths=[(AVAIL) / n] * n, hAlign='CENTER')
    outer.setStyle(TableStyle([
        ('LEFTPADDING', (0, 0), (-1, -1), 3), ('RIGHTPADDING', (0, 0), (-1, -1), 3),
        ('TOPPADDING', (0, 0), (-1, -1), 0), ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    story.append(Spacer(1, 8))
    story.append(KeepTogether(outer))
    story.append(Spacer(1, 10))

def embed_image(story, path, max_width=None, max_height=None, caption=None):
    from PIL import Image as PILImage
    if max_width is None: max_width = AVAIL
    if max_height is None: max_height = PAGE_H * 0.34
    im = PILImage.open(path); ow, oh = im.size
    ratio = min(max_width / ow, max_height / oh, 1.0)
    story.append(Spacer(1, 8))
    story.append(Image(path, width=ow * ratio, height=oh * ratio))
    if caption: story.append(Paragraph(caption, S['caption']))
    story.append(Spacer(1, 8))

# ------------------------------------------------------------------ charts
def build_charts():
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    matplotlib.font_manager.fontManager.addfont('/usr/share/fonts/truetype/freefont/FreeSerif.ttf')
    plt.rcParams['font.sans-serif'] = ['DejaVu Sans', 'FreeSerif']
    plt.rcParams['axes.unicode_minus'] = False

    cats_, classes = parse_features()
    order = ['A', 'B', 'C', 'D', 'E']
    labels = {'A': 'A Essential', 'B': 'B Competitive', 'C': 'C Differentiating',
              'D': 'D Experimental', 'E': 'E Long-term'}
    counts = [classes.get(k, 0) for k in order]
    total = sum(counts)
    p1 = os.path.join(BASE, 'chart_classes.png')
    if sum(classes.values()) == 0:
        p1 = None
        fig = None
    else:
        fig, ax = plt.subplots(figsize=(6.4, 3.4), dpi=200)
    cols = ['#1a4a7a', '#2d7ab3', '#5aa2c8', '#8fc3d9', '#c0d0e2']
    if fig is not None:
        wedges, _ = ax.pie(counts, colors=cols, startangle=90, counterclock=False,
                           wedgeprops=dict(width=0.34, edgecolor='white', linewidth=1.5))
        ax.text(0, 0.06, str(total), ha='center', va='center', fontsize=21, color='#142840', fontweight='bold')
        ax.text(0, -0.16, 'proposals', ha='center', va='center', fontsize=8.5, color='#5a7a96')
        legend_labels = [f'{labels[k]}  ({classes.get(k, 0)})' for k in order]
        ax.legend(wedges, legend_labels, loc='center left', bbox_to_anchor=(1.02, 0.5),
                  frameon=False, fontsize=8.5, labelcolor='#142840')
        ax.set_aspect('equal')
        fig.tight_layout()
        fig.savefig(p1, bbox_inches='tight', facecolor='white')
        plt.close(fig)
    else:
        p1 = None

    p2 = os.path.join(BASE, 'chart_costs.png')
    fig, ax = plt.subplots(figsize=(6.6, 3.1), dpi=200)
    stages = ['Stage 1\nDevelopment', 'Stage 2\nEarly commercial', 'Stage 3\nEnterprise scale']
    low = [25, 700, 5000]; high = [60, 2100, 50000]
    xs = range(3)
    ax.bar(xs, [h - l for l, h in zip(low, high)], bottom=low, width=0.5,
           color='#2d7ab3', alpha=0.85, edgecolor='#1a4a7a', linewidth=1.0)
    for i, (l, h) in enumerate(zip(low, high)):
        ax.text(i, h * 1.12, f'${l:,}-${h:,}/mo', ha='center', fontsize=8.5, color='#142840')
    ax.set_yscale('log'); ax.set_ylim(10, 90000)
    ax.set_xticks(list(xs)); ax.set_xticklabels(stages, fontsize=8.5, color='#142840')
    ax.set_ylabel('USD per month (log)', fontsize=8.5, color='#5a7a96')
    ax.spines['top'].set_visible(False); ax.spines['right'].set_visible(False)
    ax.grid(axis='y', linestyle='--', alpha=0.2)
    ax.tick_params(colors='#5a7a96', labelsize=8)
    fig.tight_layout()
    fig.savefig(p2, bbox_inches='tight', facecolor='white')
    plt.close(fig)
    return p1, p2, cats_, classes

# ------------------------------------------------------------ feature parsing
def parse_features():
    """Parse 02_FEATURE_INVENTORY.md category tables -> [(category, rows)], class counts."""
    md = open(os.path.join(ROOT, 'EARTH-COMMONS-RESEARCH', '02_FEATURE_INVENTORY.md'), encoding='utf-8').read()
    cats, rows_out, classes = [], [], {}
    cur_cat, cur_rows = None, []
    for line in md.split('\n'):
        m = re.match(r'^## (C\d+)\. (.+?)\s*$', line)
        if m:
            if cur_cat and cur_rows:
                cats.append((cur_cat, cur_rows)); rows_out.extend(cur_rows)
            cur_cat, cur_rows = f'{m.group(1)} {m.group(2)}', []
            continue
        if line.startswith('|') and '---' not in line:
            cells = [c.strip() for c in line.strip().strip('|').split('|')]
            if len(cells) >= 8 and cells[0] not in ('#', 'Rank', 'Category'):
                if cells[0].startswith('#'):  # header row of feature tables
                    continue
                if cur_cat is None:
                    continue
                idx, feat, how, users, _data, diff, klass = cells[0], cells[1], cells[2], cells[3], cells[4], cells[5], cells[6]
                cur_rows.append([idx, feat, how, users, diff, klass])
                k = klass.strip()[:1]
                if k in 'ABCDE':
                    classes[k] = classes.get(k, 0) + 1
    if cur_cat and cur_rows:
        cats.append((cur_cat, cur_rows)); rows_out.extend(cur_rows)
    return cats, classes

# ------------------------------------------------------------------ content
def chapters(story, chart1, chart2):
    # 1 ------------------------------------------------------------------
    h1(story, 'Chapter 1  Executive Summary')
    body(story, 'EARTH COMMONS is a proposed global, cloud-hosted, browser-based geographical intelligence '
        'platform with the tagline <b>"Geography for Humanity."</b> It integrates, in one coherent environment, '
        'a worldwide 2D/3D atlas, a historical geography research environment, professional 3D visualization, '
        'scientific scenario modelling, a structured GIS curriculum, a reproducible research workspace, a planning '
        'studio, an AI assistant that operates authorized tools, a persistent personal workspace, and a professional '
        'network. This report is the Phase 0 deliverable: a complete research and readiness package prepared before '
        'any application code is written.')
    body(story, 'The GIS ecosystem is mature but fragmented. Professional depth lives in desktop tools (QGIS, ArcGIS Pro), '
        'Earth-observation wealth lives in portals (Copernicus, NASA Earthdata, USGS), historical geography lives in archives '
        '(David Rumsey, Library of Congress, national collections), and modelling lives in local scientific toolkits (GRASS, SAGA, '
        'Whitebox). None of these connect discovery, analysis, modelling, education, reporting and collaboration around a single '
        'provenance-bearing data catalogue. EARTH COMMONS does not claim that any single feature is unique; its strategy is '
        '<b>integration with scientific provenance</b> - every layer and model carries source, method, date, licence, resolution '
        'and uncertainty, and observations, reconstructions, modelled estimates and hypothetical scenarios are never mixed.')
    callout_row(story, [('23', 'projects investigated'), ('255', 'feature proposals'),
                        ('40+', 'data sources & APIs assessed'), ('10', 'phased roadmap stages')])
    body(story, 'The final assessment is <b>GO - WITH CONDITIONS</b>. The platform is technically feasible with verified, '
        'licence-compatible technology: MapLibre GL JS v5+ (BSD-3-Clause, globe projection since January 2025) and CesiumJS '
        '(Apache-2.0) as map engines, PostgreSQL+PostGIS as the spatial database (starting on Supabase behind an abstraction '
        'layer), GDAL/Rasterio/GeoPandas workers with GRASS invoked as an isolated subprocess, object storage plus CDN for '
        'imagery and tiles, and a provider-agnostic AI gateway. Conditions that must be satisfied before coding are listed in '
        'Chapter 16 and include an external legal review of the GPL-subprocess and ODbL strategies, a boundary-data spine that '
        'excludes GADM from commercial paths, and hard cost quotas that make the free tier honest rather than hopeful.')

    # 2 ------------------------------------------------------------------
    h1(story, 'Chapter 2  Vision, Users and Product Requirements')
    body(story, 'The vision is a single environment where a school student, a university researcher, a government analyst and a '
        'professional consultant can all work - at different depths - on the same Earth. The platform serves all seven continents, '
        'all oceans, the 193 UN member states and the two observer states, dependencies and special administrative regions, '
        'disputed territories and polar regions. A global entity model distinguishes sovereign states, observer states, territories, '
        'dependencies, administrative regions, disputed territories, historical entities, geographic features and marine regions. '
        'Disputed boundaries are never presented as universally agreed facts: alternative representations, source attribution and '
        'status descriptions are first-class data.')
    h2(story, '2.1 Users and jobs to be done')
    add_table(story, ['Segment', 'Primary jobs', 'Success measure'], [
        ['School students', 'Explore places, complete map assignments, learn concepts', 'First useful map in under 60 seconds'],
        ['University / GIS students', 'Learn GIS practically; build verifiable portfolios', 'Portfolio projects published with citations'],
        ['Teachers', 'Prepare lessons and dashboards, track progress', 'Lesson creation under 30 minutes'],
        ['GIS professionals', 'Ingest, style, analyze, export print-quality outputs', 'Replaces two or more desktop tools'],
        ['Scientists', 'Reproducible workflows, provenance, uncertainty', 'Analysis re-runs bit-identical'],
        ['Planners / engineers', 'Site suitability, exposure screening, scenarios', 'Screening outputs with explicit limits'],
        ['Governments / NGOs', 'Coordinated mapping, validated contributions', 'Interoperable with OSM/HOT ecosystems'],
    ], [0.20, 0.47, 0.33], caption='Table 2-1. Primary user segments and their success measures.')
    h2(story, '2.2 Product principles')
    bullets(story, [
        '<b>Science first.</b> Every layer and model carries source, method, date, licence, resolution and uncertainty.',
        '<b>Provenance everywhere.</b> A result without citations does not ship.',
        '<b>Provider independence.</b> No map or data provider is hardcoded; connectors are swappable.',
        '<b>Progressive complexity.</b> One workspace serves beginners through professionals.',
        '<b>Honest limits.</b> No fabricated coverage; no deceptive unlimited-free-compute promises.',
        '<b>Security from day one.</b> OWASP-aligned controls, tenant isolation, audit logging.',
        '<b>Proprietary core, open integration.</b> Our code stays proprietary; third-party licences are respected individually.'])
    body(story, 'The product comprises ten departments - Earth Atlas, Earth Time Machine, Earth 3D, Earth Futures, Earth Academy, '
        'Earth Research, Earth Builder, Earth Intelligence, My Workspace and Earth Network - specified in full in the companion '
        'PRD (01_PRODUCT_REQUIREMENTS.md) and decomposed into 250 feature proposals in Chapter 9 and Appendix A. Non-functional '
        'targets: 99.5 percent monthly availability at early-commercial stage; map-tile p95 latency under 300 ms when CDN-cached; '
        'API p95 under 400 ms; WCAG 2.1 AA accessibility; a design point of 100,000 registered users and 10,000 concurrent sessions.')

    # 3 ------------------------------------------------------------------
    h1(story, 'Chapter 3  Investigation Methodology and Sources')
    body(story, 'The investigation combined official documentation, public repository metadata, product pages and targeted '
        'live web verification. Thirty-one web searches were executed on 20 November 2026 to confirm licence texts, pricing '
        'tiers and quota policies for the highest-risk items (search log retained in research_json/). Where a figure could not '
        'be confirmed it is marked approximate or UNVERIFIED and scheduled for confirmation before the dependent build phase.')
    bullets(story, [
        'Licence verification: official licence pages and repositories read for QGIS (GPL v2+), GRASS, SAGA, WhiteboxTools '
        '(open-core plus paid Pro), OTB (Apache-2.0 since 6.0), PostGIS (GPL v2 with the server-side use FAQ), GDAL (MIT/X11), '
        'GeoServer (GPL v2), MapLibre (BSD-3), OpenLayers (BSD-2), GeoNode (GPL-3.0), OpenDroneMap (AGPL-3.0), Kepler.gl (MIT), '
        'QField (GPL v2+), CesiumJS (Apache-2.0), Tasking Manager (BSD-2 class), GADM (non-commercial only), OSM (ODbL plus '
        'tile-server policy), WorldPop (CC-BY 4.0), GFW (CC-BY 4.0), WorldCover (CC-BY 4.0), CDS/ERA5 (royalty-free perpetual, '
        'CC-BY transition), Microsoft Buildings (ODbL).',
        'Pricing verification: Supabase free tier (500 MB database, 5 GB egress, 50,000 monthly active users, Pro from 25 USD/month), '
        'Neon free plan, Cesium ion tiers (free individual non-commercial; paid individual 149 USD/month), Mapbox (50,000 free '
        'map loads then about 5 USD per 1,000), Google Earth Engine (free non-commercial; commercial requires registration).',
        'Quota verification: NASA api.nasa.gov default 1,000 requests per hour per key; Copernicus Data Space Ecosystem account '
        'quotas documented (exact numbers to re-verify at build time); OSMF tile usage policy forbidding bulk downloads.'])
    body(story, 'Repository inspection depth is documented honestly: architecture was studied from official documentation and '
        'published repository structure; no claim of a complete file-by-file audit of all 23 repositories is made, and any '
        'repository-specific claim not directly confirmed is marked for verification at integration time.')

    # 4 ------------------------------------------------------------------
    h1(story, 'Chapter 4  The 23-Project Investigation')
    body(story, 'Each project was studied for purpose, architecture, licence, strengths, weaknesses and its lesson for EARTH '
        'COMMONS. The table below condenses the findings; the full project-by-project analysis is in 03_COMPETITOR_ANALYSIS.md. '
        'Licence conclusions marked "verified" were confirmed against official sources on 20 November 2026.')
    add_table(story, ['Project', 'What it is / architecture', 'Licence (status)', 'Lesson for EARTH COMMONS'], [
        ['QGIS', 'Leading desktop GIS; C++/Qt, Python plugins, processing framework wrapping GRASS/SAGA/OTB',
         'GPL v2+ (verified)', 'Plugin/processing registry pattern for our analysis service; layer-tree UX'],
        ['GRASS GIS', 'Scientific GIS with modular r./v./t. commands; terrain, hydrology, temporal framework',
         'GPL (subprocess only)', 'Job-based processing service; temporal data model; hydrology algorithms'],
        ['SAGA GIS', 'Geoscientific toolset; terrain and hydrology strengths', 'GPL v2 (verified)', 'Optional algorithm provider behind GRASS'],
        ['WhiteboxTools', 'Rust library; LiDAR, hydrology, terrain; 700+ tools', 'Open-core + paid Pro (verified)', 'Budget Pro only if a measured quality gap appears'],
        ['Orfeo ToolBox', 'CNES remote-sensing pipeline; classification, segmentation', 'Apache-2.0 (verified)', 'Safest heavy RS toolkit for commercial use'],
        ['QField', 'Mobile field collection for QGIS projects; offline sync', 'GPL v2+ (verified)', 'Offline/delta-sync patterns for future field module'],
        ['GeoLibre', 'Lightweight cloud-native browser GIS (active, v3.x releases)', 'Verify in repo', 'Closest philosophical competitor; study its onboarding'],
        ['PostGIS', 'Spatial database extension: geometry types, GiST indexes, raster, topology',
         'GPL v2; server-side use safe (verified FAQ)', 'Adopt as core spatial database'],
        ['GeoServer', 'Java OGC services hub: WMS/WFS/WCS/WMTS, GeoWebCache', 'GPL v2 (verified)', 'OGC endpoints matter to institutions; adopt later if demanded'],
        ['GDAL', 'Universal raster/vector translator; 200+ drivers; COG; /vsicurl/', 'MIT/X11 (verified)', 'Adopt as ingestion backbone'],
        ['MapLibre', 'Community GL maps; vector tiles; terrain; globe in v5.0 (Jan 2025)', 'BSD-3 (verified)', 'Adopt as 2D/globe engine; no per-load fees'],
        ['OpenLayers', 'Veteran web mapping; broad projections and OGC support', 'BSD-2 (verified)', 'Fallback for advanced OGC editing needs'],
        ['GeoNode', 'Spatial data infrastructure: Django + PostGIS + GeoServer + catalogue', 'GPL-3.0', 'Metadata-first catalogue lessons; ops burden validates our modular approach'],
        ['OpenDroneMap', 'Photogrammetry: orthophotos, DEMs, point clouds', 'AGPL-3.0 (verified)', 'Never embed; bring-your-own endpoint isolation'],
        ['Kepler.gl', 'Uber large-scale geo-visualization on MapLibre/deck.gl', 'MIT (verified)', 'Optional embed for tabular-data exploration'],
        ['Copernicus Browser', 'Hosted Sentinel browser; OData/STAC/openEO APIs; quotas', 'Free service; data open incl. commercial', 'Primary imagery backbone via connector'],
        ['Google Earth Engine', 'Petabyte catalog and server-side computation', 'Free non-commercial; commercial registration (verified)', 'Optional research path only; never the commercial backbone'],
        ['OpenStreetMap', 'Community global vector database; APIs and extracts', 'Data ODbL; public tiles NOT for bulk use (verified)', 'Adopt data + self-host geocoder/tiles'],
        ['HOT / Tasking Manager', 'Humanitarian mapping coordination and validation', 'BSD-2 class (verify LICENSE.md)', 'Campaign patterns for Earth Network; interoperate'],
        ['NASA Earthdata', 'EOSDIS: CMR discovery API, GIBS tiles, product holdings', 'NASA open data', 'Adopt via connector (CMR + GIBS)'],
        ['USGS', 'EarthExplorer, The National Map, earthquake feeds', 'Public domain (per product)', 'Adopt via connector (Landsat + hazards)'],
        ['WorldPop', 'Gridded population modelling with uncertainty layers', 'CC-BY 4.0 (verified)', 'Adopt as primary population layer'],
        ['Kaggle Datasets', 'Aggregated community datasets and notebooks', 'Per-dataset; no blanket rights', 'Teaching index only; licence gate per item'],
    ], [0.13, 0.36, 0.21, 0.30], font_scale=0.94,
       caption='Table 4-1. Condensed results of the 23-project investigation (full detail: 03_COMPETITOR_ANALYSIS.md).')
    h2(story, '4.1 Cross-project technology map')
    add_table(story, ['Capability', 'Projects in that space', 'EARTH COMMONS decision'], [
        ['Ingest and conversion', 'GDAL', 'GDAL (MIT)'],
        ['Spatial database', 'PostGIS, GeoNode', 'PostGIS'],
        ['Terrain and hydrology algorithms', 'GRASS, SAGA, WhiteboxTools', 'GRASS subprocess + in-house; Whitebox optional'],
        ['Remote sensing classification', 'OTB, Google Earth Engine', 'OTB + scikit-learn'],
        ['2D rendering', 'MapLibre, OpenLayers, Kepler.gl', 'MapLibre v5 (optional Kepler embed)'],
        ['3D rendering', 'CesiumJS, Google Earth', 'CesiumJS with self-hosted terrain'],
        ['OGC services', 'GeoServer, GeoNode', 'Python tile/OGC stack first; GeoServer later if institutional demand'],
        ['Photogrammetry', 'OpenDroneMap', 'External BYO endpoint (AGPL isolation)'],
        ['Population data', 'WorldPop', 'Connector'],
        ['Earth observation data', 'Copernicus, NASA, USGS, GEE', 'CDSE/NASA/USGS connectors; GEE optional non-commercial'],
    ], [0.24, 0.36, 0.40], caption='Table 4-2. Which projects overlap, complement, or must stay isolated.')

    # 5 ------------------------------------------------------------------
    h1(story, 'Chapter 5  Branding and UI/UX Research')
    body(story, 'Interface study of ArcGIS Online and Pro, QGIS, Google Earth, Cesium, the Copernicus Browser, Kepler.gl, '
        'GeoNode and the HOT Tasking Manager shows a consistent split: professional tools are dense and powerful but impose a '
        'steep learning curve; consumer globes are friendly but analytically shallow; portals are calm but workflow-poor. '
        'EARTH COMMONS targets the synthesis: professional information density with consumer-grade first contact, and source '
        'transparency as a visible design element rather than a buried link.')
    h2(story, '5.1 Original brand strategy')
    bullets(story, [
        '<b>Positioning:</b> "The world, understood together." Serious global platform from student to scientist; never gamified, never cluttered.',
        '<b>Logo direction:</b> an abstract earth-meridian mark - a circle intersected by longitude arcs forming a subtle C for Commons; single-weight geometry, monochrome-first, legible from 16 to 256 pixels.',
        '<b>Land and Sea palette:</b> deep space navy for dark surfaces, terrain green and ocean teal accents, warm sand highlight; paper-white light theme with ink text.',
        '<b>Typography:</b> Inter for dense UI data; a serif display face (Source Serif class) for narrative moments; a mono face for coordinates and code - all under open licences.',
        '<b>Map identity:</b> contour-line motif, always-visible attribution bar, graticule toggle as a brand signature.',
        '<b>Motion:</b> 150-250 ms ease-out, restrained, honoring reduced-motion settings.'])
    h2(story, '5.2 Application shell and design tokens')
    body(story, 'The shell is a three-column workspace: a left department rail with tool drawers; a central map or globe canvas '
        'with a status strip and (in Time Machine) a timeline; and a right context panel that stacks the layer manager, dataset '
        'details, Time Machine controls, the AI assistant and the sticky-notes panel. On tablet and mobile the context panel '
        'becomes a bottom sheet and the map remains dominant. All interactive targets respect the 44-pixel touch minimum.')
    add_table(story, ['Token', 'Light theme', 'Dark theme'], [
        ['Background', '#FFFFFF', '#0B1220'],
        ['Surface', '#F6F7F9', '#111A2C'],
        ['Border', '#E3E7EC', '#22304A'],
        ['Text primary', '#16202E', '#E8EDF4'],
        ['Accent (sea teal)', '#0E7C86', '#3EC1CB'],
        ['Accent 2 (terrain green)', '#2E7D4F', '#6BC08B'],
        ['Highlight (sand)', '#C89B3C', '#E3C27E'],
    ], [0.40, 0.30, 0.30], caption='Table 5-1. Core design tokens (full set in 12_UI_UX_SPECIFICATION.md).')
    body(story, 'Accessibility commitments: WCAG 2.1 AA contrast, colorblind-safe palettes with a simulation toggle, complete '
        'keyboard map navigation, ARIA live regions for job progress, screen-reader summaries for charts, and visible focus '
        'state everywhere. What the interface deliberately avoids: dashboard-template aesthetics, decorative controls without '
        'function, dark-pattern upgrade nags, and any "AI magic" that does not show its tools and sources.')

    # 6 ------------------------------------------------------------------
    h1(story, 'Chapter 6  Competitor Comparison Matrix')
    body(story, 'The commercial landscape was assessed feature by feature. Pricing figures are approximations from vendor '
        'pages (verified where noted) and change frequently; they are planning inputs, not quotations.')
    add_table(story, ['Platform', 'Pricing signal (approx; verify)', 'Strengths', 'Where EARTH COMMONS can improve'], [
        ['ArcGIS Online', 'User types from about 100 USD (Viewer) to 2,600+ USD/yr (GIS Professional); Creator about 700 USD/yr',
         'Deep ecosystem, hosted layers, support', 'Free student tier; transparent provenance; integrated history and AI'],
        ['ArcGIS Pro', 'Included with GIS Professional user type; about 2,300-2,800 USD/yr standalone',
         'Full desktop analysis and cartography', 'Browser-first equivalents for common workflows'],
        ['QGIS', 'Free', 'Power, plugins, freedom', 'Cloud collaboration, persistence, sharing'],
        ['Google Earth', 'Free', 'Simple 3D globe and imagery', 'Analysis layers, uploads, exports'],
        ['Google Earth Engine', 'Free non-commercial; commercial requires registration (verified)',
         'Catalog and parallel compute', 'Free/open data path with commercial-legal clarity'],
        ['Google Maps Platform', 'Pay-as-you-go; 2025 pricing restructure (verify per SKU)',
         'Basemap and routing quality', 'MapLibre + open-data stack avoids per-load fees'],
        ['Cesium ion', 'Free individual non-commercial; paid 149 USD/mo individual (verified)',
         'Best-in-class 3D tiles ecosystem', 'CesiumJS (Apache-2.0) with self-hosted terrain'],
        ['Mapbox', '50,000 free map loads/mo, then about 5 USD per 1,000 (verified)',
         'Polished GL maps and tooling', 'MapLibre eliminates per-load billing'],
        ['GeoServer / GeoNode', 'Free + operations cost', 'OGC standards and catalogues', 'Managed equivalents for non-SDI users'],
        ['Copernicus Browser', 'Free with documented quotas', 'Sentinel access and temporal tools', 'EO-to-analysis-to-report pipeline'],
    ], [0.17, 0.30, 0.25, 0.28], font_scale=0.94,
       caption='Table 6-1. Commercial competitor matrix (full matrix in 03_COMPETITOR_ANALYSIS.md).')
    body(story, '<b>Features every serious GIS platform needs:</b> projection handling, layer management, streaming tiles, '
        'measurement, attribute tables, search, export and print, uploads, authentication and APIs. <b>Well served today:</b> '
        'basemap and imagery streaming, desktop analysis depth, OGC publishing, population data. <b>Poorly served or '
        'fragmented:</b> historical geography as an integrated timeline; scenario modelling with provenance in the browser; '
        'AI that executes audited GIS tools; education wired to live global data; a free student-grade platform with a '
        'credible professional upgrade path; transparent licence and gap surfacing. The differentiation strategy is '
        'integration plus provenance plus pedagogy - honestly framed, with no manufactured uniqueness claims.')

    # 7 ------------------------------------------------------------------
    h1(story, 'Chapter 7  Licensing and Intellectual Property Analysis')
    body(story, 'EARTH COMMONS application code is proprietary. Open-source components are used under their own licences and '
        'open datasets under their own terms; the compliance register (11_LICENSING_AND_COMPLIANCE.md) maps every dependency '
        'and dataset to obligations, and a CI artifact (SBOM plus licence scan plus dataset manifest) blocks unregistered '
        'dependencies. The five licence patterns below drive all integration decisions.')
    add_table(story, ['Pattern', 'Meaning', 'EARTH COMMONS policy'], [
        ['Permissive library (MIT/BSD/Apache)', 'Minimal obligations', 'Use freely; keep notices; record in SBOM'],
        ['Server-side tool execution (GPL, e.g., GRASS)', 'Copyleft on derived works', 'Execute as separate process in isolated containers; no source linkage; external legal review documents the rationale'],
        ['Database via protocol (GPL PostGIS)', 'Server separate from client', 'Officially safe: the PostGIS FAQ states applications using it via SQL are not forced to GPL (verified)'],
        ['Network copyleft (AGPL, e.g., OpenDroneMap)', 'Copyleft over network use', 'Never embed or fork; bring-your-own external endpoint only'],
        ['Data ODbL / CC-BY / NC', 'Share-alike / attribution / non-commercial', 'ODbL derived-database obligations tracked per layer; CC-BY attribution auto-appended; non-commercial sources (GADM verified) blocked from commercial paths'],
    ], [0.26, 0.24, 0.50], caption='Table 7-1. Licence patterns and policies.')
    body(story, 'Key verified licence facts: GADM is "freely available for academic use and other non-commercial use. '
        'Redistribution or commercial use is not allowed without prior permission"; Sentinel data are free including commercial '
        'use with attribution; the Copernicus Climate Data Store licence is free, worldwide, non-exclusive, royalty-free and '
        'perpetual with a CC-BY transition announced in 2025; Landsat is public domain; WorldPop, Global Forest Watch and ESA '
        'WorldCover are CC-BY 4.0; Microsoft and Overture building footprints are ODbL-class; WhiteboxTools has moved to an '
        'open-core plus paid Pro model; OpenDroneMap is AGPL-3.0. Ownership boundaries separate our proprietary code, user '
        'uploads, user-created projects, derived catalogues (where ODbL share-alike can attach) and community contributions; '
        'the EULA, Terms of Service, Privacy Policy, Acceptable Use, AI Addendum and Scientific Claims Disclaimer drafts are '
        'listed in the compliance register and require external legal review before launch.')

    # 8 ------------------------------------------------------------------
    h1(story, 'Chapter 8  Feature Proposals: 255 Opportunities')
    body(story, 'Two hundred and fifty-five distinct feature proposals were generated across 25 categories (the Atlas '
        'category carries fifteen; the others ten each), each classified as Essential (A), Competitive (B), Differentiating '
        '(C), Experimental (D) or Long-term (E), scored for prioritization, and specified with problem, users, data and API '
        'requirements, difficulty and competitor comparison in 02_FEATURE_INVENTORY.md. The distribution below shows a '
        'deliberate profile: nearly one in five proposals is essential table stakes, while the largest share consists of '
        'differentiating opportunities that leverage integration.')
    callout_row(story, [('25', 'categories'), ('10+', 'proposals each'), ('25', 'top-priority features selected')])
    if chart1: embed_image(story, chart1, max_width=AVAIL*0.86, max_height=PAGE_H*0.28,
        caption='Figure 8-1. Distribution of the 255 feature proposals by class.')
    body(story, 'The 25 strongest opportunities deserve priority because they combine high user impact with technical '
        'feasibility on verified free/open data. The top ten: the global 2D map workspace; the layer manager; population-within-area '
        'plus zonal statistics; global entity search; auto-generated country and region pages with data-coverage panels; source '
        'typology badges (original map, digitized record, reconstruction, modelled estimate, modern observation); the provenance '
        'graph; the tool-using AI assistant; the format ingestion hub; and the 3D globe view. The full ranked list with '
        'justifications appears in 02_FEATURE_INVENTORY.md; the complete 250-proposal inventory is Appendix A of this report.')

    # 9 ------------------------------------------------------------------
    h1(story, 'Chapter 9  Signature User Workflows')
    body(story, 'Seven end-to-end workflows define the integration contract for the platform and become automated tests in '
        'Phase 1 and beyond. Each workflow, from user input to final result, is specified in 20_USER_WORKFLOWS.md; their '
        'common skeleton is: search and discovery through the catalogue, server-side processing through the job engine, '
        'provenance capture at every step, and export with automatic attribution.')
    add_table(story, ['Workflow', 'Journey highlights', 'Hard rules enforced'], [
        ['W1 Student research: population change of Abbottabad', 'Entity search - country page with coverage panel - AOI zonal sums across dataset years - AI explains methods with citations - report with auto citations and limitations section',
         'Timeline starts at first verified dataset year; no invented history'],
        ['W2 Flood analysis', 'Catalogue suggests DEM, rivers, rainfall, population - parameterized susceptibility model with validation and ROC - baseline versus custom scenarios - report with provenance appendix',
         'Output labelled "susceptibility screening, not a prediction"'],
        ['W3 Historical geography', 'Timeline shows only verified coverage - typology badges - georeferenced overlay with residuals - split compare - lesson sharing',
         'No fabricated continuous annual coverage; gaps rendered as gaps'],
        ['W4 Urban planning', 'Sketch AOI - screening pack computes slope, flood, land-cover conflict, accessibility, population, water - scenario table',
         'Permanent banner: screening only; professional review required'],
        ['W5 Satellite research', 'Sentinel scene picker via STAC - NDVI/NBR time series - change detection - cross-check with GFW and WorldCover - export with citations',
         'Model-derived layers labelled as derived'],
        ['W6 GIS professional', 'Chunked upload of GeoPackage and GeoTIFF - CRS auto-detect - validation and tiling - geoprocessing chain - export; provenance graph records every op',
         'Upload licence declaration required'],
        ['W7 Humanitarian mapping', 'Campaign task grid - mapper/validator roles - explicit data-policy choice (private layer or sanctioned OSM pathways) - situation map with sources bar',
         'No unsanctioned bulk imports; community policies respected'],
    ], [0.22, 0.50, 0.28], font_scale=0.94, caption='Table 9-1. The seven signature workflows.')

    # 10 -----------------------------------------------------------------
    h1(story, 'Chapter 10  Global Data Strategy and API Register')
    body(story, 'Forty-plus sources were assessed for coverage, resolution, authentication, free access, commercial use, '
        'attribution and integration method (full register: 06_DATASETS_AND_APIS.md). The strategy rests on a '
        'provider-independent connector system: application code references logical dataset identifiers only, every connector '
        'surfaces licence and attribution metadata automatically, and no provider URL appears outside the connector registry.')
    add_table(story, ['Source', 'Access terms (verified 2026-11-20)', 'Integration', 'Decision'], [
        ['Copernicus Data Space (Sentinel-1/2/3/5P)', 'Free incl. commercial; account quotas documented', 'STAC / OData / openEO', 'Adopt - primary imagery backbone'],
        ['NASA Earthdata / CMR / GIBS', 'Open data; public CMR search; 1,000 req/hour default on api.nasa.gov', 'CMR + WMTS', 'Adopt'],
        ['USGS (Landsat, TNM, earthquakes)', 'Public domain class; EarthExplorer account', 'APIs', 'Adopt'],
        ['Copernicus CDS / ERA5', 'Royalty-free perpetual licence; CC-BY transition 2025', 'CDS API', 'Adopt - climate engine'],
        ['WorldPop', 'CC-BY 4.0', 'Gridded downloads', 'Adopt - population'],
        ['ESA WorldCover / GFW', 'CC-BY 4.0 (verified)', 'COG / APIs', 'Adopt - land cover, forest'],
        ['OpenStreetMap / Overture', 'ODbL share-alike; tile servers not for bulk use', 'Extracts; self-host tiles', 'Adopt with obligations'],
        ['Natural Earth / GeoNames', 'Public domain / CC-BY 4.0', 'Static', 'Adopt - seed layers, gazetteer'],
        ['GADM', 'Non-commercial only (verified)', '-', 'Avoid commercially'],
        ['Google Earth Engine', 'Non-commercial free; commercial registration', 'Python API', 'Optional research path'],
        ['Mapbox / Google Maps Platform', 'Per-load/pay-per-use (verified pricing pages)', '-', 'Avoid as defaults; optional premium'],
    ], [0.26, 0.36, 0.20, 0.18], font_scale=0.94, caption='Table 10-1. Dataset and API register highlights.')
    body(story, 'Standards adopted: STAC for catalogues, COG for raster storage of record, PMTiles/MVT for tile delivery, '
        'GeoParquet for analytical vectors, Zarr/NetCDF for scientific arrays, OGC API and WMS/WMTS/WFS endpoints for '
        'institutional interoperability, ISO 19115-inspired metadata, and CSL/BibTeX citation export. Public tile servers and '
        'scraped portals are prohibited as production dependencies; tiles are self-generated and CDN-delivered.')

    # 11 -----------------------------------------------------------------
    h1(story, 'Chapter 11  Architecture, Database and Infrastructure')
    body(story, 'The architecture is a modular monolith with separated workers: a Next.js BFF and FastAPI core, a Redis-class '
        'job queue feeding containerized GIS workers (GDAL, Rasterio, GeoPandas, GRASS subprocess, OTB), a TiTiler-class tile '
        'service over COGs, PostgreSQL+PostGIS for metadata and spatial queries, object storage plus CDN for imagery, tiles '
        'and exports, and an AI gateway. Heavy geoprocessing never runs on the web tier; every external fetch runs from '
        'egress-restricted workers through allow-listed connectors.')
    if os.path.exists(os.path.join(BASE, 'system_architecture.png')):
        embed_image(story, os.path.join(BASE, 'system_architecture.png'), max_width=AVAIL,
                    max_height=PAGE_H*0.34, caption='Figure 11-1. System architecture (diagrams/system_architecture.png).')
    h2(story, '11.1 Database and storage')
    body(story, 'Supabase (PostgreSQL + PostGIS with built-in authentication, storage and row-level security) is the Stage-1 '
        'platform: its free tier offers 500 MB of database, 5 GB egress and 50,000 monthly active users (verified), with Pro '
        'from 25 USD/month. All application SQL is standard Postgres behind an interface layer, with defined migration '
        'triggers toward self-managed or cloud-managed Postgres (database above 100 GB, sustained spatial-query concurrency, '
        'or compliance-driven PITR). Neon is evaluated as the serverless alternative. Satellite imagery, raw rasters, global '
        'vector dumps and tile caches never live inside Postgres: they live in object storage as COG, PMTiles and GeoParquet '
        'with metadata rows only. The initial schema covers users, organizations, roles, geo entities, datasets and versions, '
        'licences and sources, map layers, projects, notes, jobs, the model registry and runs with mandatory output-typing, '
        'historical items with typology, AI interactions with costs and citations, subscriptions, usage records and an '
        'append-only audit log.')
    if os.path.exists(os.path.join(BASE, 'erd.png')):
        embed_image(story, os.path.join(BASE, 'erd.png'), max_width=AVAIL, max_height=PAGE_H*0.34,
                    caption='Figure 11-2. Initial data model (diagrams/erd.png; full schema: 07_DATABASE_ARCHITECTURE.md).')
    h2(story, '11.2 Processing and data flow')
    if os.path.exists(os.path.join(BASE, 'data_flow.png')):
        embed_image(story, os.path.join(BASE, 'data_flow.png'), max_width=AVAIL, max_height=PAGE_H*0.34,
                    caption='Figure 11-3. Ingestion and job lifecycle with provenance (diagrams/data_flow.png).')
    h2(story, '11.3 Infrastructure scenarios and costs')
    add_table(story, ['Stage', 'Composition', 'Estimated monthly cost'], [
        ['Stage 1 - Development and pilot', 'Vercel Hobby + Supabase Free + one worker VM + Upstash/R2 free tiers',
         'about 25-60 USD'],
        ['Stage 2 - Early commercial', 'Vercel Pro or Cloudflare + Supabase Pro/Neon + 2-4 worker VMs + TiTiler nodes + R2 + managed Redis + monitoring',
         'about 260-960 USD'],
        ['Stage 3 - Enterprise scale', 'EKS/ECS or Cloud Run + RDS/Aurora PostGIS replicas + autoscaled worker fleet + GPU pool for AI + multi-TB storage + SIEM-class security',
         'about 5,000-50,000+ USD'],
    ], [0.22, 0.50, 0.28], caption='Table 11-1. Three infrastructure scenarios (detail and migration triggers: 09_CLOUD_INFRASTRUCTURE.md).')
    if chart2: embed_image(story, chart2, max_width=AVAIL*0.9, max_height=PAGE_H*0.26,
        caption='Figure 11-4. Monthly infrastructure cost ranges by stage (log scale; planning estimates).')

    # 12 -----------------------------------------------------------------
    h1(story, 'Chapter 12  Earth Intelligence: AI Architecture')
    body(story, 'The AI department is tool-first, not text-first. The assistant plans over an allow-listed tool API executed '
        'with the calling user\u2019s own permissions: catalogue search, entity lookup, layer description and statistics, '
        'geometry measurement, model-output explanation, and draft-only spatial SQL and Python that never execute without '
        'explicit user approval in a capped sandbox. Every factual answer must map to a citation (dataset metadata, model '
        'registry entries or curated sources) or be rewritten; tool results are wrapped as data, never as instructions, and '
        'destructive operations (publish, delete, modify shared content, org settings, messaging) are excluded by design.')
    if os.path.exists(os.path.join(BASE, 'ai_tool_execution.png')):
        embed_image(story, os.path.join(BASE, 'ai_tool_execution.png'), max_width=AVAIL, max_height=PAGE_H*0.34,
                    caption='Figure 12-1. AI tool execution workflow (diagrams/ai_tool_execution.png).')
    body(story, 'Model strategy is provider-agnostic: hosted frontier APIs through a gateway for consumer tiers, user-provided '
        'keys as an option, and documented self-hosting of open-weight models (Qwen, DeepSeek, Llama families via Ollama, '
        'llama.cpp or vLLM) for institutions that require full privacy. Cost is a design input: per-plan token budgets, '
        'per-turn tool limits, daily org caps, anomaly kill-switches and visible usage dashboards. No inference is assumed '
        'free at scale, and AI interactions are logged with model, tools, cost and citations, exportable and deletable by '
        'the user with a 12-month default retention (90-day opt-out).')

    # 13 -----------------------------------------------------------------
    h1(story, 'Chapter 13  Security and Threat Model')
    body(story, 'Security architecture targets OWASP ASVS Level 2 with NIST CSF functions as the management frame. Identity: '
        'short-lived JWTs with rotating refresh, TOTP and WebAuthn multi-factor options, org-based RBAC mirrored by row-level '
        'security, and step-up authentication for destructive actions. Application: schema validation at every boundary, '
        'sandboxed file-upload validation with GDAL and size caps, parameterized SQL (AI-generated SQL is draft-only), strict '
        'content-security policy, SSRF-restricted egress, and layered rate limits. Data: TLS everywhere, provider-side '
        'encryption at rest, managed secrets with rotation, org-tenant isolation, append-only audit logging, GDPR-class '
        'export and deletion tooling. Infrastructure: private worker subnets with egress allow-lists, dependency and image '
        'scanning with SBOM, patch SLAs, WAF and DDoS protection at the edge, and quarterly restore drills.')
    body(story, 'The STRIDE threat model (full table: 10_SECURITY_AND_THREAT_MODEL.md) identifies credentials, user project '
        'data, org-confidential datasets, AI cost budgets, provider keys, uploaded files and public map infrastructure as '
        'prime assets, with prompt injection, privilege escalation through AI, cost abuse and supply-chain compromise as the '
        'signature risks. AI-specific mitigations include tool-token scoping below user privileges, instruction-firewall '
        'framing, citation grounding checks and red-team suites. No certification (SOC 2, ISO 27001) is claimed; a staged '
        'enterprise roadmap moves from disclosure policy and penetration test to SSO and, only if contracts demand, real '
        'certification projects with real costs.')

    # 14 -----------------------------------------------------------------
    h1(story, 'Chapter 14  The Future of GIS: 2027-2045')
    body(story, 'Technology assessment distinguishes established, emerging and speculative capabilities. Established today: '
        'cloud-native formats (COG, STAC, PMTiles), 3D Tiles as an OGC standard, open Sentinel and Landsat streams, and '
        'classical geospatial machine learning. Emerging: AI agents operating GIS tools with tool-calling reliability, '
        'natural-language spatial analysis, city-scale digital twins, automated feature extraction with foundation-model '
        'lineages, and geospatial knowledge graphs. Speculative and excluded from committed roadmaps: fully autonomous '
        'research workflows, planetary-scale foundation models as production systems, and general digital-twin governance.')
    add_table(story, ['Horizon', 'What EARTH COMMONS becomes', 'Conditions and risks'], [
        ['2027-2030: The integrated GIS platform',
         'One catalogue with licences and gaps; Atlas, Time Machine, Workspace mature; Academy drives student acquisition; first institutional tenants; grounded AI copilot',
         'Content curation effort; operations maturity; funding discipline'],
        ['2030-2035: The geographical intelligence platform',
         'Regional digital-twin screening; validated scenario libraries; reproducible publishing on the provenance graph; open-weight AI for institutions; data partnerships',
         'Trust becomes the product as AI-generated geography floods the market'],
        ['2035-2045: The planetary intelligence platform (conditional)',
         'Near-real-time planetary dashboard of human-environment systems; historical-present-future continuum queries; education and policy simulation in one environment',
         'Requires capital, scientific consortium governance, and sustained cost discipline - a vision, not a plan'],
    ], [0.20, 0.46, 0.34], font_scale=0.94, caption='Table 14-1. Three strategic visions (full analysis: 21_FUTURE_OF_GIS.md).')
    body(story, 'The thesis for how EARTH COMMONS changes the future of GIS: from tools to questions (students ask geography '
        'questions and the platform assembles data, method and citation); from hidden sources to visible provenance; from '
        'local files to a living catalogue; from chatbots to grounded agents that earn trust by operating tools within '
        'permissions; and from prediction hype to uncertainty literacy, where susceptibility, probability and certainty are '
        'visibly different things.')

    # 15 -----------------------------------------------------------------
    h1(story, 'Chapter 15  Roadmap, Costs and Scaling')
    body(story, 'The roadmap is ten gated phases; no phase starts before the previous phase passes its acceptance criteria. '
        'With one to three senior engineers plus part-time design, the realistic calendar to commercial readiness is twelve to '
        'eighteen months, with a public pilot achievable after Phase 2 (about five to six months).')
    add_table(story, ['Phase', 'Deliverables', 'Duration', 'Gate (must pass)'], [
        ['0 Research and readiness', 'This package; licence register; threat model; decision log', 'Complete', 'Architecture review; legal memo; budget sign-off'],
        ['1 Core platform foundation', 'Auth, orgs, RBAC, audit; schema; connector registry (3 connectors); MapLibre workspace; upload pipeline; design system; security baseline', '8-10 wks', 'PRD acceptance criteria; measured performance'],
        ['2 Earth Atlas', 'Full catalogue; country pages; Sentinel-2 browser; DEM pipeline; export layouts', '8-10 wks', 'Workflow W1 (minus AI); Lighthouse targets'],
        ['3 Earth Time Machine', 'Timeline engine; typology model; PD map ingestion; georeferencing; compare views', '6-8 wks', 'W3; no fabricated continuity (audit)'],
        ['4 My Workspace', 'Notes, sticky panel, links, tags, autosave, search, recommendations (own content only)', '4-6 wks', 'Panel parity across departments'],
        ['5 Academy and Research', 'Curriculum CMS; 12 flagship modules; assignments; portfolio verifier; projects and citations', '8-10 wks', 'Pilot class completes a module'],
        ['6 Earth Intelligence', 'AI gateway; 8 read-only tools; citation checker; sandbox; budgets; self-host guide', '8-10 wks', 'Injection suite passes; zero unauthorized tool calls'],
        ['7 Earth Futures', 'Model registry; flood and landslide susceptibility with validation; drought monitor; scenarios; uncertainty viz', '10-12 wks', 'W2 end-to-end; disclaimers enforced'],
        ['8 Earth Builder', 'Sketch on terrain; suitability MCDA; constraint stacks; planning reports', '6-8 wks', 'W4; banner non-dismissible'],
        ['9 Earth Network', 'Profiles; verified portfolios; publishing; challenges and campaigns; moderation', '6-8 wks', 'Trust and safety policy published'],
        ['10 Commercial readiness', 'Billing and quotas; org admin and SSO hooks; audit exports; DR drills; pen test; legal finalization', '8-12 wks', 'First institutional pilot; DR within RTO'],
    ], [0.18, 0.44, 0.10, 0.28], font_scale=0.9, caption='Table 15-1. Phased roadmap (full detail: 16_DEVELOPMENT_ROADMAP.md).')
    h2(story, '15.1 Cost plan')
    body(story, 'Development-stage burn for a minimal team is about 105-310 USD/month including infrastructure, tooling and '
        'AI experimentation. Early commercial operations rise to about 700-2,100 USD/month including amortized legal and '
        'security work and metered AI. Unit economics are enforced by quotas: the free tier is capped by design so that its '
        'cost stays below 30 percent of revenue. Break-even at Stage 2 requires roughly 1,100 Professional-equivalent '
        'subscriptions or a handful of institutional contracts; the plan and its guardrails are in 15_COST_AND_SCALING_PLAN.md.')
    h2(story, '15.2 Performance and testing')
    body(story, 'Measurable budgets (none claimed as achieved until measured at the Phase-1 gate): atlas LCP under 2.5 s; '
        'CDN-cached tile p95 under 300 ms; entity search p95 under 500 ms; a 10,000 square kilometre zonal statistics job under '
        '20 s; API p95 under 400 ms. The test plan spans unit, contract, spatial-correctness golden datasets (GRASS '
        'cross-checked against in-house implementations), workflow-level E2E for W1-W7, k6 load to 10,000 concurrent map '
        'sessions, security fuzzing and injection suites, accessibility CI, monthly restore drills, and a cross-browser and '
        'device matrix. Spatial query benchmarks run as release gates; regressions block merges.')

    # 16 -----------------------------------------------------------------
    h1(story, 'Chapter 16  Risks, Open Decisions and Final Recommendation')
    body(story, 'The top scored risks are discipline risks rather than technology risks: free-tier cost explosion (mitigated '
        'by hard quotas and kill-switches), team bandwidth against ten-phase scope (mitigated by ruthless phase gates and '
        'deferred E-class features), and funding runway before institutional revenue (mitigated by staged launch and the '
        'Academy growth engine). Legal risk concentrates in the GPL-subprocess pattern and ODbL derived-database obligations; '
        'both carry documented external legal review as a hard precondition. The full twenty-item register with owners is '
        '17_RISK_REGISTER.md; ten pending decisions and fourteen research gaps with deadlines are 18_OPEN_DECISIONS.md.')
    h2(story, '16.1 Direct answers to the final questions')
    add_table(story, ['Question', 'Answer'], [
        ['Is the product technically feasible?', 'Yes. Every capability maps to verified, licence-compatible technology; differentiation comes from integration, provenance and pedagogy, which a small senior team can build with discipline.'],
        ['Strongest initial architecture?', 'Next.js BFF + FastAPI core + Redis queue + containerized GIS workers (GDAL/Rasterio/GeoPandas, GRASS subprocess) + PostGIS + object storage/CDN + MapLibre/CesiumJS front end + provider-agnostic connectors.'],
        ['Which database to start with?', 'Supabase (PostgreSQL + PostGIS) behind an abstraction layer; migration triggers defined; Neon evaluated as alternative.'],
        ['Which APIs to integrate first?', 'Natural Earth, Overture/OSM-derived, Copernicus Data Space STAC, NASA CMR/GIBS, USGS hazards, WorldPop, then CDS/ERA5.'],
        ['Which map engine?', 'MapLibre GL JS v5+ for 2D and globe; CesiumJS for 3D; OpenLayers held as fallback.'],
        ['Biggest infrastructure costs?', 'Tile and imagery delivery at scale, worker compute, AI serving, and storage growth - all metered and cache-fronted.'],
        ['Largest technical risks?', 'Free-tier cost abuse, global map performance, AI grounding integrity - mitigated by quotas, PMTiles-first design and the citation checker.'],
        ['What to build first?', 'Phase 1-2: platform foundation plus Earth Atlas with three connectors, the upload pipeline and country pages.'],
        ['What should wait?', 'Paleogeography reconstructions, growth simulations, gridded population projections, hosted notebooks at scale, marketplace, native apps (all class E).'],
        ['What genuinely differentiates?', 'Integrated atlas + history + EO + models + education under one provenance graph; tool-using AI with citations; honest gap display; student-to-scientist continuity; verifiable portfolios.'],
        ['Must be resolved before coding?', 'Legal memo (GPL subprocess and ODbL), boundary-data spine decision, basemap strategy, licence texts U1-U4, budget sign-off, and acceptance of the science-claims policy.'],
    ], [0.30, 0.70], font_scale=0.94, caption='Table 16-1. Direct answers to the final decision questions.')
    h2(story, '16.2 Final recommendation')
    body(story, '<b>GO - WITH CONDITIONS.</b> The conditions: (1) an external legal memo covering GPL tool execution and ODbL '
        'obligations; (2) confirmation of the commercial boundary spine excluding GADM; (3) approval of Stage-1 and Stage-2 '
        'budgets with honest free-tier quotas; (4) the provider-independent connector design locked as an acceptance criterion; '
        'and (5) the scientific-claims policy - method, version, uncertainty and explicit non-prediction labelling on every '
        'model output - written into the PRD as testable acceptance criteria. With these conditions met, implementation may '
        'begin with Phase 1. No application code has been written during this research assignment.')

# ------------------------------------------------------------------ appendices
def appendix_features(story, cats):
    h1(story, 'Appendix A  Feature Inventory: 255 Proposals')
    body(story, 'The complete inventory from 02_FEATURE_INVENTORY.md, reproduced in compact form. Class: A Essential, '
        'B Competitive, C Differentiating, D Experimental, E Long-term. Difficulty: L under one week, M one to four weeks, '
        'H one to three months, XL beyond three months.')
    for cat, rows in cats:
        h2(story, cat)
        add_table(story, ['#', 'Feature', 'What it does / problem it solves', 'Users', 'Diff.', 'Class'],
                  rows, [0.068, 0.20, 0.457, 0.12, 0.06, 0.095], font_scale=0.9)

def appendix_register(story):
    h1(story, 'Appendix B  Dataset and API Register (Compact)')
    body(story, 'Condensed from 06_DATASETS_AND_APIS.md. Full field-level detail (resolution, update frequency, '
        'authentication, API limits, integration method) in the source file. Verification date: 2026-11-20.')
    rows = [
        ['OpenStreetMap', 'Data ODbL 1.0; public tile servers not for bulk/production use (verified)', 'Adopt data; self-host tiles and geocoder'],
        ['Natural Earth', 'Public domain', 'Adopt (overview layers)'],
        ['GeoNames', 'CC-BY 4.0; API hourly limits (verify tier)', 'Adopt (gazetteer seed)'],
        ['GADM', 'Non-commercial only; redistribution and commercial use need permission (verified)', 'Avoid commercially'],
        ['WorldPop', 'CC-BY 4.0 (verified)', 'Adopt (primary population)'],
        ['Overture Maps', 'Per-theme licensing; buildings ODbL-class (verified docs)', 'Adopt (buildings, divisions, places)'],
        ['Microsoft Building Footprints', 'ODbL (verified)', 'Adopt (alternative source)'],
        ['Copernicus Data Space', 'Sentinel data free incl. commercial; account quotas documented (verified)', 'Adopt - primary imagery backbone'],
        ['NASA Earthdata / CMR / GIBS', 'Open data; CMR public search; api.nasa.gov default 1,000 req/h/key (verified)', 'Adopt'],
        ['USGS (Landsat/TNM/earthquakes)', 'Public-domain class (verify per product)', 'Adopt'],
        ['Copernicus CDS / ERA5', 'Free, worldwide, royalty-free, perpetual; CC-BY transition announced (verified)', 'Adopt - climate engine'],
        ['ESA WorldCover', 'CC-BY 4.0, free without restriction of use (verified)', 'Adopt (land cover)'],
        ['Global Forest Watch', 'Portal datasets CC-BY 4.0 (verified)', 'Adopt (forest module)'],
        ['Google Earth Engine', 'Free non-commercial; commercial requires registration (verified)', 'Optional research path only'],
        ['UN Data / World Bank', 'Open; terms per dataset (verify)', 'Adopt (indicators)'],
        ['GHSL (JRC)', 'Open (verify licence text)', 'Adopt (urban growth)'],
        ['OpenTopography', 'Per-dataset licences; API key tiers', 'Investigate (LiDAR)'],
        ['GEBCO', 'Free with attribution (verify latest)', 'Adopt (bathymetry)'],
        ['David Rumsey / LoC / OldMapsOnline', 'Per-item terms; many non-commercial or public domain', 'Per-item licence gate'],
        ['Mapbox / Google Maps Platform', 'Per-load and pay-per-use pricing (verified pages)', 'Avoid as defaults'],
        ['MapTiler / Stadia / Protomaps', 'Free developer tiers; MapLibre-compatible', 'Investigate (premium basemaps)'],
        ['Nominatim (self-host) / OSRM / Valhalla', 'OSS engines; ODbL data obligations', 'Adopt (geocoding, routing)'],
        ['SoilGrids / WorldClim / CHELSA', 'Free with terms (verify per version)', 'Investigate'],
        ['EM-DAT / WDPA / GVP / GEM', 'Registration or restricted redistribution (verify each)', 'Display-only panels'],
    ]
    add_table(story, ['Source', 'Key verified terms', 'Decision'], rows, [0.26, 0.46, 0.28],
              font_scale=0.9, caption='Table B-1. Compact register (40+ sources assessed; highlights shown).')

def appendix_sources(story):
    h1(story, 'Appendix C  Sources and Bibliography')
    body(story, 'All sources accessed 20 November 2026 during the research phase. Where terms are known to change, the '
        'companion research files mark the item for re-verification before the dependent build phase.')
    srcs = [
        ('QGIS - licence and documentation', 'https://qgis.org/'),
        ('GRASS GIS - project and documentation', 'https://grass.osgeo.org/'),
        ('SAGA GIS - SourceForge project', 'https://saga-gis.sourceforge.io/'),
        ('WhiteboxTools - pricing and open-core tiers', 'https://www.whiteboxgeo.com/'),
        ('Orfeo ToolBox - download and FAQ (Apache-2.0 since 6.0)', 'https://www.orfeo-toolbox.org/'),
        ('QField - licence statement (GPL v2+)', 'https://qfield.org/'),
        ('GeoLibre - project site', 'https://geolibre.app/ ; repository https://github.com/opengeos/GeoLibre'),
        ('PostGIS - licence FAQ (server-side use)', 'https://postgis.net/'),
        ('GeoServer - licence', 'https://geoserver.org/'),
        ('GDAL - licence (MIT/X11)', 'https://gdal.org/'),
        ('MapLibre - globe projection in GL JS v5 (January 2025)', 'https://maplibre.org/'),
        ('OpenLayers - licence', 'https://openlayers.org/'),
        ('GeoNode - project', 'https://geonode.org/'),
        ('OpenDroneMap - repository licence (AGPL-3.0)', 'https://github.com/OpenDroneMap/ODM'),
        ('Kepler.gl - repository licence (MIT)', 'https://github.com/keplergl/keplergl'),
        ('Copernicus Data Space Ecosystem - portal, APIs, quotas and limitations', 'https://dataspace.copernicus.eu/ ; https://documentation.dataspace.copernicus.eu/'),
        ('Google Earth Engine - noncommercial tiers and commercial transition', 'https://earthengine.google.com/ ; https://developers.google.com/earth-engine'),
        ('OpenStreetMap - ODbL and tile usage policy', 'https://www.openstreetmap.org/ ; https://operations.osmfoundation.org/policies/tiles/'),
        ('HOT - Tasking Manager and organization', 'https://www.hotosm.org/ ; https://tasks.hotosm.org/ ; https://github.com/hotosm'),
        ('NASA Earthdata - CMR and api.nasa.gov authentication and rate limits', 'https://www.earthdata.nasa.gov/ ; https://cmr.earthdata.nasa.gov/ ; https://api.nasa.gov/'),
        ('USGS - EarthExplorer, The National Map, Earthquake Hazards Program', 'https://www.usgs.gov/ ; https://earthexplorer.usgs.gov/'),
        ('WorldPop - data licence FAQ (CC-BY 4.0)', 'https://www.worldpop.org/'),
        ('Kaggle Datasets - per-dataset licences', 'https://www.kaggle.com/datasets'),
        ('GADM - licence page (non-commercial)', 'https://gadm.org/license.html'),
        ('Supabase - pricing and free-plan limits', 'https://supabase.com/pricing'),
        ('Neon - pricing and free plan', 'https://neon.com/pricing'),
        ('Cesium - ion pricing plans; CesiumJS Apache-2.0', 'https://cesium.com/pricing/ ; https://cesium.com/platform/cesiumjs/'),
        ('Mapbox - pricing page', 'https://www.mapbox.com/pricing'),
        ('Esri - ArcGIS Online user types and pricing', 'https://www.esri.com/en-us/arcgis/products/arcgis-online/pricing'),
        ('Copernicus Climate Data Store - licence to use Copernicus Products', 'https://cds.climate.copernicus.eu/'),
        ('ESA WorldCover - data licence (CC-BY 4.0)', 'https://esa-worldcover.org/'),
        ('Global Forest Watch - open data portal licences', 'https://data.globalforestwatch.org/'),
        ('Overture Maps - attribution and licensing documentation', 'https://docs.overturemaps.org/'),
        ('Microsoft Building Footprints - ODbL statement', 'https://github.com/microsoft/USBuildingFootprints ; https://planetarycomputer.microsoft.com/'),
        ('Natural Earth - public domain vector data', 'https://www.naturalearthdata.com/'),
        ('GeoNames - database and API terms', 'https://www.geonames.org/'),
        ('Nominatim - self-hosting and usage policy', 'https://nominatim.org/'),
        ('Protomaps - PMTiles and planet builds', 'https://protomaps.com/'),
        ('OWASP - Top 10 and Application Security Verification Standard', 'https://owasp.org/'),
        ('NIST Cybersecurity Framework', 'https://www.nist.gov/cyberframework'),
        ('Companion research files (this package)', 'EARTH-COMMONS-RESEARCH/00-21 markdown files; diagrams/; research_json/ search log'),
    ]
    for title, url in srcs:
        story.append(Paragraph(f'{title} - {url}', S['url']))

# ------------------------------------------------------------------ header/footer
def on_page(canvas, doc):
    canvas.saveState()
    canvas.setFont('FreeSerif', 7.5)
    canvas.setFillColor(TEXT_MUTED)
    canvas.drawString(M_LEFT, PAGE_H - 40, DOC_TITLE)
    canvas.setStrokeColor(ACCENT)
    canvas.setLineWidth(1.2)
    canvas.line(M_LEFT, PAGE_H - 46, PAGE_W - M_RIGHT, PAGE_H - 46)
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.5)
    canvas.line(M_LEFT, M_BOTTOM - 14, PAGE_W - M_RIGHT, M_BOTTOM - 14)
    canvas.setFont('FreeSerif', 7.5)
    canvas.drawString(M_LEFT, M_BOTTOM - 26, 'EARTH COMMONS Research Package - Phase 0')
    canvas.drawRightString(PAGE_W - M_RIGHT, M_BOTTOM - 26, f'Page {doc.page}')
    canvas.restoreState()

# ------------------------------------------------------------------ build
def main():
    chart1, chart2, cats, classes = build_charts()
    doc = TocDocTemplate(OUT, pagesize=A4,
                         leftMargin=M_LEFT, rightMargin=M_RIGHT,
                         topMargin=M_TOP, bottomMargin=M_BOTTOM,
                         title=DOC_TITLE, author='Z.ai', creator='Z.ai',
                         subject='Global GIS research, technical intelligence and product blueprint')
    story = []
    toc = TableOfContents()
    toc.levelStyles = [
        ParagraphStyle('TOC0', fontName='FreeSerif', fontSize=11, leading=18, textColor=TEXT_PRIMARY, leftIndent=6),
        ParagraphStyle('TOC1', fontName='FreeSerif', fontSize=9.5, leading=14, textColor=TEXT_MUTED, leftIndent=22),
    ]
    story.append(Spacer(1, 6))
    story.append(Paragraph('<b>Table of Contents</b>', S['h1']))
    story.append(HRFlowable(width='100%', color=ACCENT, thickness=1.4, spaceBefore=0, spaceAfter=10))
    story.append(toc)
    story.append(PageBreak())

    chapters(story, chart1, chart2)
    appendix_features(story, cats)
    appendix_register(story)
    appendix_sources(story)

    doc.multiBuild(story, onFirstPage=on_page, onLaterPages=on_page)
    print('BODY OK ->', OUT, 'pages built with multiBuild')

if __name__ == '__main__':
    main()
