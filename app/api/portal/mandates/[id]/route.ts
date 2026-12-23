import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { auditLogs, bids, upiMandates } from "@/lib/schema";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["pending", "blocked", "approved", "failed", "rejected"]);

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  let status = "";
  try {
    status = String(((await request.json()) as { status?: unknown }).status || "");
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (!ALLOWED.has(status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });

  const db = getDb()!;
  const [existing] = await db
    .select()
    .from(upiMandates)
    .where(and(eq(upiMandates.id, id), eq(upiMandates.tenantId, session.tenant.id)))
    .limit(1);
  if (!existing) return NextResponse.json({ error: "Mandate not found" }, { status: 404 });

  const [mandate] = await db
    .update(upiMandates)
    .set({ status, updatedAt: new Date() })
    .where(eq(upiMandates.id, id))
    .returning();
  await db.update(bids).set({ upiStatus: status, updatedAt: new Date() }).where(eq(bids.id, existing.bidId));
  await db.insert(auditLogs).values({
    tenantId: session.tenant.id,
    actorEmail: session.user.email,
    action: "upi.status",
    detail: { mandateId: id, status },
  });
  return NextResponse.json({ mandate });
}
