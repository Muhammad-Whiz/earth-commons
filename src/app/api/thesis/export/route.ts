import { NextRequest, NextResponse } from "next/server";
import { AlignmentType, Document, Footer, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { ensureDiaryThesisTables } from "@/lib/db-bootstrap";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Thesis export (Phase 6). Real .docx via the `docx` npm package, following
 * the /api/notes/export conventions: signed-in only (401), scoped lookup by
 * userId (404 when missing or not yours), inline validation of the stored
 * JSON fields with defensive parsing so a corrupted row degrades to a plain
 * "(missing)" line instead of failing the whole export.
 */

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

interface SectionJson {
  heading?: unknown;
  body?: unknown;
}

interface ReferenceJson {
  title?: unknown;
  authors?: unknown;
  year?: unknown;
  doi?: unknown;
  url?: unknown;
  venue?: unknown;
}

function parseSections(json: string | null | undefined): SectionJson[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as SectionJson[]) : [];
  } catch {
    return [];
  }
}

function parseReferences(json: string | null | undefined): ReferenceJson[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as ReferenceJson[]) : [];
  } catch {
    return [];
  }
}

function asText(v: unknown): string {
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
}

/** Body text -> display paragraphs: blank lines separate blocks, single newlines are soft breaks. */
function bodyBlocks(body: string): string[][] {
  return body
    .split(/\n{2,}/)
    .map((block) => block.split("\n").filter((line) => line.trim().length > 0))
    .filter((lines) => lines.length > 0);
}

function safeFilePart(s: string, fallback: string): string {
  const part = s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return part || fallback;
}

/** "[1] A. Author (2021). Title. Venue. https://doi.org/10.x/y" */
function referenceLine(ref: ReferenceJson, n: number): string {
  const authors = Array.isArray(ref.authors) ? ref.authors.filter((a): a is string => typeof a === "string") : [];
  const authorText = authors.length > 0 ? authors.join(", ") : "unknown authors";
  const year = typeof ref.year === "number" ? ref.year : "n.d.";
  const parts = [`[${n}] ${authorText} (${year}). ${asText(ref.title) || "untitled"}`];
  const venue = asText(ref.venue);
  if (venue) parts.push(venue);
  const doi = asText(ref.doi);
  if (doi) parts.push(`https://doi.org/${doi}`);
  else {
    const url = asText(ref.url);
    if (url) parts.push(url);
  }
  return parts.join(". ").replace(/\. https:/, ". https:") + (parts.length > 1 ? "." : "");
}

async function buildDocx(thesis: {
  title: string;
  abstract: string;
  status: string;
  sections: string;
  references: string;
}): Promise<Buffer> {
  const sections = parseSections(thesis.sections);
  const references = parseReferences(thesis.references);
  const children: Paragraph[] = [];

  // title page-ish heading
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 2_400, after: 240 },
      children: [new TextRun({ text: thesis.title.trim() || "Untitled thesis", bold: true, size: 56 })],
    })
  );
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `EARTH COMMONS Thesis Hub | status: ${thesis.status}`,
          italics: true,
          size: 22,
          color: "555555",
        }),
      ],
    })
  );
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 0 },
      children: [
        new TextRun({ text: `Generated ${new Date().toISOString().slice(0, 10)}`, size: 20, color: "777777" }),
      ],
    })
  );

  // abstract
  if (thesis.abstract.trim()) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 2_400, after: 120 }, children: [new TextRun({ text: "Abstract" })] }));
    for (const block of bodyBlocks(thesis.abstract)) {
      block.forEach((line, i) => {
        children.push(
          new Paragraph({
            spacing: { after: i === block.length - 1 ? 120 : 40 },
            children: [new TextRun({ text: line, size: 22, italics: true })],
          })
        );
      });
    }
  }

  // sections
  for (const section of sections) {
    const heading = asText(section.heading).trim();
    const body = asText(section.body);
    if (!heading && !body.trim()) continue;
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 120 },
        children: [new TextRun({ text: heading || "(untitled section)" })],
      })
    );
    const blocks = bodyBlocks(body);
    if (blocks.length === 0) {
      children.push(new Paragraph({ children: [new TextRun({ text: "(empty section)", italics: true, color: "888888" })] }));
    } else {
      for (const block of blocks) {
        block.forEach((line, i) => {
          children.push(
            new Paragraph({
              spacing: { after: i === block.length - 1 ? 120 : 40 },
              children: [new TextRun({ text: line, size: 22 })],
            })
          );
        });
      }
    }
  }

  // references: numbered [1]..[n]
  children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 120 }, children: [new TextRun({ text: "References" })] }));
  if (references.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: "(no references yet)", italics: true, color: "888888" })] }));
  } else {
    references.forEach((ref, i) => {
      children.push(
        new Paragraph({
          spacing: { after: 80 },
          children: [new TextRun({ text: referenceLine(ref, i + 1), size: 20 })],
        })
      );
    });
  }

  const doc = new Document({
    styles: { default: { document: { run: { font: "Georgia", size: 22 } } } },
    sections: [
      {
        properties: {},
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `EARTH COMMONS Thesis Hub, generated ${new Date().toISOString().slice(0, 10)}, licensed for educational use`,
                    size: 16,
                    italics: true,
                    color: "777777",
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

export async function GET(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`thesis:export:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const params = new URL(req.url).searchParams;
  const format = params.get("format") ?? "";
  const id = params.get("id");

  if (format !== "docx") {
    return NextResponse.json({ error: "format must be docx" }, { status: 400 });
  }
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const thesis = await db.thesis.findFirst({ where: { id, userId } });
  if (!thesis) return NextResponse.json({ error: "Thesis not found" }, { status: 404 });

  const buffer = await buildDocx(thesis);
  const base = `ec-thesis-${safeFilePart(thesis.title, "draft")}`;
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": DOCX_MIME,
      "Content-Disposition": `attachment; filename="${base}.docx"`,
      "Cache-Control": "no-store",
    },
  });
}
