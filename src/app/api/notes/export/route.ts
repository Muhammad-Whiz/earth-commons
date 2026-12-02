import { NextRequest, NextResponse } from "next/server";
import { AlignmentType, Document, Footer, Packer, Paragraph, TextRun } from "docx";
import * as XLSX from "xlsx";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { ensureDiaryThesisTables } from "@/lib/db-bootstrap";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Notes diary exports (Phase 7). All exports require a signed-in user and
 * scope every lookup by userId (401 signed out, 404 not found / not yours).
 *
 * - docx: real .docx via the `docx` npm package (pure JS)
 * - xlsx: real .xlsx via SheetJS, one note or ?all=1 for every entry
 * - pdf:  HONEST PATH = print-ready HTML (text/html, inline). There is no
 *   server-side PDF renderer in package.json, so we do not fake one; the page
 *   opens with the browser print dialog which produces the PDF.
 */

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function safeFilePart(s: string, fallback: string): string {
  const part = s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return part || fallback;
}

/** Parse "yyyy-mm-dd" as UTC; return null when invalid. */
function parseIsoDate(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function longDate(date: string): string {
  const d = parseIsoDate(date);
  if (!d) return date;
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

/** Body text -> display paragraphs: blank lines separate blocks, single newlines are soft breaks. */
function bodyBlocks(body: string): string[][] {
  return body
    .split(/\n{2,}/)
    .map((block) => block.split("\n").filter((line) => line.trim().length > 0))
    .filter((lines) => lines.length > 0);
}

function metaLine(note: { mood: string | null; weatherNote: string | null }): string {
  return [note.mood ? `Mood: ${note.mood}` : null, note.weatherNote ? `Weather: ${note.weatherNote}` : null]
    .filter(Boolean)
    .join("   |   ");
}

export async function GET(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`diary-notes:export:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const params = new URL(req.url).searchParams;
  const format = params.get("format") ?? "";
  const id = params.get("id");
  const all = params.get("all") === "1";

  if (!["docx", "xlsx", "pdf"].includes(format)) {
    return NextResponse.json({ error: "format must be docx, xlsx or pdf" }, { status: 400 });
  }
  if (all && format !== "xlsx") {
    return NextResponse.json({ error: "all=1 is only available for format=xlsx" }, { status: 400 });
  }
  if (!all && !id) {
    return NextResponse.json({ error: "Missing id (or all=1 for the xlsx table)" }, { status: 400 });
  }

  if (all) {
    const notes = await db.diaryNote.findMany({
      where: { userId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });
    return xlsxResponse(notes, "ec-notes-all.xlsx");
  }

  const note = await db.diaryNote.findFirst({ where: { id: id as string, userId } });
  if (!note) return NextResponse.json({ error: "Note not found" }, { status: 404 });

  const base = `ec-note-${note.date}-${safeFilePart(note.title, "entry")}`;

  if (format === "docx") {
    const buffer = await buildDocx(note);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": DOCX_MIME,
        "Content-Disposition": `attachment; filename="${base}.docx"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "xlsx") {
    return xlsxResponse([note], `${base}.xlsx`);
  }

  // format === "pdf": print-ready HTML (see honesty note at the top)
  return new NextResponse(buildPrintHtml(note), {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// ---------- docx ----------

async function buildDocx(note: {
  title: string;
  body: string;
  date: string;
  mood: string | null;
  weatherNote: string | null;
}): Promise<Buffer> {
  const children: Paragraph[] = [];

  children.push(
    new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: longDate(note.date), italics: true, size: 24, color: "666666" })],
    })
  );
  if (note.title.trim()) {
    children.push(
      new Paragraph({
        spacing: { after: 160 },
        children: [new TextRun({ text: note.title, bold: true, size: 40 })],
      })
    );
  }
  const meta = metaLine(note);
  if (meta) {
    children.push(
      new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: meta, size: 20, color: "555555" })] })
    );
  }
  const blocks = bodyBlocks(note.body);
  if (blocks.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: "(empty entry)", italics: true, color: "888888" })] }));
  } else {
    for (const block of blocks) {
      block.forEach((line, i) => {
        children.push(
          new Paragraph({
            spacing: { after: i === block.length - 1 ? 160 : 40 },
            children: [new TextRun({ text: line, size: 22 })],
          })
        );
      });
    }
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
                    text: `EARTH COMMONS Notes, generated ${new Date().toISOString().slice(0, 10)} for educational use`,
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

// ---------- xlsx ----------

function xlsxResponse(
  notes: Array<{ date: string; title: string; mood: string | null; weatherNote: string | null; tags: string | null; body: string }>,
  filename: string
): NextResponse {
  const rows: Array<Array<string>> = [["Date", "Title", "Mood", "Weather", "Tags", "Body"]];
  for (const n of notes) {
    rows.push([n.date, n.title, n.mood ?? "", n.weatherNote ?? "", n.tags ?? "", n.body]);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 12 }, { wch: 32 }, { wch: 10 }, { wch: 30 }, { wch: 22 }, { wch: 60 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Notes diary");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

// ---------- pdf (print-ready HTML, honest path) ----------

function buildPrintHtml(note: {
  title: string;
  body: string;
  date: string;
  mood: string | null;
  weatherNote: string | null;
  tags: string | null;
}): string {
  const title = note.title.trim() || "Untitled entry";
  const meta = metaLine(note);
  const tags = (note.tags ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const bodyHtml = bodyBlocks(note.body)
    .map(
      (block) =>
        `<p>${block.map((line) => escapeHtml(line)).join("<br/>")}</p>`
    )
    .join("\n      ") || `<p class="empty">(empty entry)</p>`;

  const metaHtml = meta ? `<p class="meta">${escapeHtml(meta)}</p>` : "";
  const tagsHtml = tags.length
    ? `<p class="tags">${tags.map((t) => `<span>${escapeHtml(t)}</span>`).join(" ")}</p>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(title)} - ${escapeHtml(note.date)}</title>
<style>
  :root { color-scheme: light; }
  body { font-family: Georgia, "Times New Roman", serif; color: #1c1a14; margin: 0; background: #f5f1e6; }
  .sheet { max-width: 720px; margin: 24px auto; background: #faf6ec; padding: 48px 56px 56px;
           border: 1px solid #d8d0ba; box-shadow: 0 2px 14px rgba(60, 50, 20, 0.12); }
  .date { font-style: italic; color: #6b6350; margin: 0 0 6px; }
  h1 { font-size: 26px; margin: 0 0 10px; line-height: 1.25; }
  .meta { color: #55503f; font-size: 13px; margin: 0 0 18px; }
  .tags { margin: 0 0 18px; }
  .tags span { display: inline-block; border: 1px solid #b9ae8d; border-radius: 999px; padding: 1px 10px;
               font-size: 12px; margin: 0 6px 6px 0; color: #55503f; }
  p.body-p, .sheet p { line-height: 1.65; font-size: 15px; }
  .empty { color: #9a917a; font-style: italic; }
  footer { max-width: 720px; margin: 10px auto 32px; color: #6b6350; font-size: 12px; text-align: center; }
  .hint { max-width: 720px; margin: 16px auto 0; padding: 10px 14px; background: #efe7d2; border: 1px solid #d8d0ba;
          font-size: 13px; color: #4d4837; }
  .hint button { font: inherit; margin-left: 10px; padding: 4px 12px; border: 1px solid #8a836b; background: #faf6ec;
                 cursor: pointer; border-radius: 4px; }
  @page { margin: 18mm 16mm; }
  @media print {
    body { background: #ffffff; }
    .sheet { border: none; box-shadow: none; margin: 0; max-width: none; padding: 0; background: #ffffff; }
    .hint { display: none; }
    footer { color: #666; }
  }
</style>
</head>
<body>
  <div class="hint">
    Print-ready HTML (honest export: there is no server-side PDF renderer here).
    Use your browser Print dialog to save this page as PDF.
    <button onclick="window.print()">Open print dialog</button>
  </div>
  <article class="sheet">
    <p class="date">${escapeHtml(longDate(note.date))}</p>
    <h1>${escapeHtml(title)}</h1>
    ${metaHtml}
    ${tagsHtml}
    ${bodyHtml}
  </article>
  <footer>EARTH COMMONS Notes, generated ${new Date().toISOString().slice(0, 10)} for educational use</footer>
  <script>setTimeout(function () { window.print(); }, 400);</script>
</body>
</html>`;
}
