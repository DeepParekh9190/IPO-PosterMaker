import { NextResponse } from "next/server";
import { and, desc, eq, or } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { clients } from "@/lib/schema";
import { PAN_RE, UPI_RE } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb()!;
  const rows = await db
    .select()
    .from(clients)
    .where(eq(clients.tenantId, session.tenant.id))
    .orderBy(desc(clients.createdAt))
    .limit(500);
  return NextResponse.json({ clients: rows }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const text = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const clientCode = text("clientCode");
  const name = text("name");
  const pan = text("pan").toUpperCase();
  const upiId = text("upiId") || null;
  if (!clientCode || !name || !PAN_RE.test(pan)) {
    return NextResponse.json({ error: "clientCode, name and a valid PAN are required" }, { status: 400 });
  }
  if (upiId && !UPI_RE.test(upiId)) {
    return NextResponse.json({ error: "Invalid UPI ID" }, { status: 400 });
  }
  const db = getDb()!;
  const existing = await db
    .select({ id: clients.id })
    .from(clients)
    .where(
      and(
        eq(clients.tenantId, session.tenant.id),
        or(eq(clients.clientCode, clientCode), eq(clients.pan, pan)),
      ),
    )
    .limit(1);
  if (existing.length) {
    return NextResponse.json({ error: "A client with this code or PAN already exists" }, { status: 409 });
  }
  const [created] = await db
    .insert(clients)
    .values({
      tenantId: session.tenant.id,
      clientCode,
      name,
      pan,
      dpId: text("dpId") || null,
      bankName: text("bankName") || null,
      upiId,
      phone: text("phone") || null,
      email: text("email") || null,
    })
    .returning();
  return NextResponse.json({ client: created }, { status: 201 });
}
