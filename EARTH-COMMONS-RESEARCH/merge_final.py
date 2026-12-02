#!/usr/bin/env python3
"""Merge cover.pdf (page 0) + body.pdf -> final report PDF, normalized to A4."""
import os
from pypdf import PdfReader, PdfWriter

BASE = os.path.dirname(os.path.abspath(__file__))
A4_W, A4_H = 595.28, 841.89
OUT = os.path.join(os.path.dirname(BASE), 'EARTH_COMMONS_FUTURE_OF_GIS_RESEARCH_REPORT.pdf')

def normalize(page):
    b = page.mediabox
    w, h = float(b.width), float(b.height)
    if abs(w - A4_W) > 0.3 or abs(h - A4_H) > 0.3:
        page.scale_to(A4_W, A4_H)
    return page

writer = PdfWriter()
cover = PdfReader(os.path.join(BASE, 'cover.pdf')).pages[0]
writer.add_page(normalize(cover))
for p in PdfReader(os.path.join(BASE, 'body.pdf')).pages:
    writer.add_page(normalize(p))
writer.add_metadata({
    '/Title': 'EARTH COMMONS - The Future of Geographic Intelligence',
    '/Author': 'Z.ai',
    '/Creator': 'Z.ai',
    '/Subject': 'Global GIS research, technical intelligence, 200+ innovation opportunities and product blueprint',
})
with open(OUT, 'wb') as f:
    writer.write(f)
print('FINAL ->', OUT, '| pages:', len(writer.pages))
