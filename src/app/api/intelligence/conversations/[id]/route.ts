import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const convo = await db.aiConversation.findFirst({ where: { id, userId } });
  if (!convo) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const messages = await db.aiMessage.findMany({
    where: { conversationId: id },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return NextResponse.json({
    conversation: { id: convo.id, title: convo.title, model: convo.model },
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      toolCalls: m.toolsCalled ? JSON.parse(m.toolsCalled) : [],
      citations: m.citations ? JSON.parse(m.citations) : [],
      createdAt: m.createdAt,
    })),
  });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.aiConversation.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.aiConversation.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
