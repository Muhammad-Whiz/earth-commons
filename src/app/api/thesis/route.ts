import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { ensureDiaryThesisTables } from "@/lib/db-bootstrap";

export const dynamic = "force-dynamic";

/**
 * Thesis and Research Hub (Phase 6). Owns the Thesis table.
 * Conventions copied from /api/notes (Phase 7 diary).
 *
 * Honesty: SQLite `contains` maps to LIKE, which is case-insensitive for ASCII
 * only; non-ASCII searches are case-sensitive in this sandbox.
 * `sections` and `references` are JSON strings in SQLite (portability rule:
 * no scalar lists), so the API validates and re-stringifies them at the
 * boundary and hands the client parsed arrays.
 */

const STATUSES = ["draft", "review", "final"] as const;

const SectionSchema = z.object({
  heading: z.string().max(200).default(""),
  body: z.string().max(20_000).default(""),
});

const ReferenceSchema = z.object({
  id: z.string().max(80).optional(),
  title: z.string().min(1, "reference needs a title").max(300),
  authors: z.array(z.string().max(120)).max(30).default([]),
  year: z.number().int().min(1400).max(2200).optional(),
  venue: z.string().max(200).optional(),
  doi: z.string().max(200).optional(),
  url: z.string().max(600).optional(),
  source: z.string().max(40).optional(),
});

type SectionInput = z.infer<typeof SectionSchema>;
type ReferenceInput = z.infer<typeof ReferenceSchema>;

interface JsonArrayResult {
  ok: true;
  value: string;
}
interface JsonArrayError {
  ok: false;
  error: string;
}

/**
 * Accepts either an already-parsed array or a JSON string (the wire format the
 * editor sends, mirroring how SQLite stores it), validates every item with the
 * given zod schema and returns the normalized JSON string for storage.
 */
function parseJsonArray(
  raw: unknown,
  label: string,
  itemSchema: z.ZodType<SectionInput | ReferenceInput>,
  maxItems: number,
  maxChars: number
): JsonArrayResult | JsonArrayError {
  let value: unknown = raw;
  if (typeof value === "string") {
    if (value.length > maxChars) {
      return { ok: false, error: `${label} payload too large (max ${maxChars.toLocaleString()} chars)` };
    }
    try {
      value = JSON.parse(value);
    } catch {
      return { ok: false, error: `${label} is not valid JSON` };
    }
  }
  if (!Array.isArray(value)) return { ok: false, error: `${label} must be a JSON array` };
  if (value.length > maxItems) {
    return { ok: false, error: `${label} has too many items (max ${maxItems})` };
  }
  const cleaned: Array<SectionInput | ReferenceInput> = [];
  for (let i = 0; i < value.length; i++) {
    const r = itemSchema.safeParse(value[i]);
    if (!r.success) {
      return { ok: false, error: `${label}[${i}]: ${r.error.issues[0]?.message ?? "invalid item"}` };
    }
    cleaned.push(r.data);
  }
  return { ok: true, value: JSON.stringify(cleaned) };
}

const ThesisUpsertSchema = z.object({
  id: z.string().cuid().optional().nullable(),
  title: z.string().max(200).default(""),
  abstract: z.string().max(6_000).default(""),
  status: z.enum(STATUSES).default("draft"),
  sections: z.unknown().optional(),
  references: z.unknown().optional(),
});

// ---------- serialization: parsed arrays out, never raw JSON strings ----------

function safeParseArray(json: string | null | undefined): unknown[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function serializeThesis(row: {
  id: string;
  title: string;
  abstract: string;
  sections: string;
  references: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    title: row.title,
    abstract: row.abstract,
    sections: safeParseArray(row.sections) as SectionInput[],
    references: safeParseArray(row.references) as ReferenceInput[],
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function GET(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const params = new URL(req.url).searchParams;
  const id = params.get("id")?.trim() ?? "";
  const q = params.get("q")?.trim() ?? "";

  if (id) {
    const row = await db.thesis.findFirst({ where: { id, userId } });
    if (!row) return NextResponse.json({ error: "Thesis not found" }, { status: 404 });
    return NextResponse.json({ thesis: serializeThesis(row) });
  }

  const where: {
    userId: string;
    OR?: Array<{ title: { contains: string } } | { abstract: { contains: string } }>;
  } = { userId };
  if (q) {
    where.OR = [{ title: { contains: q } }, { abstract: { contains: q } }];
  }

  const rows = await db.thesis.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }],
  });
  return NextResponse.json({ theses: rows.map(serializeThesis) });
}

export async function POST(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`thesis:post:${userId}`, 90, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const parsed = ThesisUpsertSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { id, title, abstract, status } = parsed.data;

  const sectionsJson = parseJsonArray(parsed.data.sections ?? "[]", "sections", SectionSchema, 50, 1_100_000);
  if (!sectionsJson.ok) return NextResponse.json({ error: sectionsJson.error }, { status: 400 });
  const referencesJson = parseJsonArray(parsed.data.references ?? "[]", "references", ReferenceSchema, 200, 600_000);
  if (!referencesJson.ok) return NextResponse.json({ error: referencesJson.error }, { status: 400 });

  const data = { title, abstract, status, sections: sectionsJson.value, references: referencesJson.value };

  if (id) {
    const owned = await db.thesis.findFirst({ where: { id, userId } });
    if (!owned) return NextResponse.json({ error: "Thesis not found" }, { status: 404 });
    const thesis = await db.thesis.update({ where: { id }, data });
    return NextResponse.json({ thesis: serializeThesis(thesis) });
  }

  const thesis = await db.thesis.create({ data: { ...data, userId } });
  return NextResponse.json({ thesis: serializeThesis(thesis) }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`thesis:delete:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const removed = await db.thesis.deleteMany({ where: { id, userId } });
  if (removed.count === 0) return NextResponse.json({ error: "Thesis not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
