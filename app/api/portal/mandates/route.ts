import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { auditLogs, bids, clients, ipos, upiMandates } from "@/lib/schema";
import { buildUpiIntent } from "@/lib/bids-import";

export const dynamic = "force-dynamic";

/**
 * Creates a UPI collect-intent link for the client to approve inside their own UPI app.
 * This never stores a UPI PIN or initiates a debit. Production auto-debit/mandate
 * initiation must go through a licensed PSP / sponsor bank with client consent.
 */
export async function POST(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let bidId = 0;
  try {
    bidId = Number(((await request.json()) as { bidId?: unknown }).bidId);
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (!Number.isInteger(bidId)) return NextResponse.json({ error: "bidId is required" }, { status: 400 });

  const db = getDb()!;
  const [row] = await db
    .select({ bid: bids, client: clients, ipo: ipos })
    .from(bids)
    .innerJoin(clients, eq(bids.clientId, clients.id))
    .innerJoin(ipos, eq(bids.ipoId, ipos.id))
    .where(and(eq(bids.id, bidId), eq(bids.tenantId, session.tenant.id)))
    .limit(1);
  if (!row) return NextResponse.json({ error: "Bid not found" }, { status: 404 });
  if (!row.client.upiId) {
    return NextResponse.json({ error: "Client has no UPI ID in the master" }, { status: 400 });
  }

  const intent = buildUpiIntent({
    upiId: row.client.upiId,
    payeeName: session.tenant.name,
    amount: row.bid.amount,
    note: `${session.tenant.name} | ${row.ipo.name} IPO | ${row.client.clientCode}`,
  });

  const [existing] = await db
    .select()
    .from(upiMandates)
    .where(and(eq(upiMandates.tenantId, session.tenant.id), eq(upiMandates.bidId, row.bid.id)))
    .limit(1);

  let mandate;
  if (existing) {
    [mandate] = await db
      .update(upiMandates)
      .set({
        upiIntentUrl: intent,
        status: "pending",
        reinitCount: existing.reinitCount + 1,
        lastReinitAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(upiMandates.id, existing.id))
      .returning();
  } else {
    [mandate] = await db
      .insert(upiMandates)
      .values({
        tenantId: session.tenant.id,
        bidId: row.bid.id,
        upiId: row.client.upiId,
        amount: row.bid.amount,
        status: "pending",
        upiIntentUrl: intent,
      })
      .returning();
  }
  await db.update(bids).set({ upiStatus: "pending", updatedAt: new Date() }).where(eq(bids.id, row.bid.id));
  await db.insert(auditLogs).values({
    tenantId: session.tenant.id,
    actorEmail: session.user.email,
    action: "upi.intent",
    detail: { bidId: row.bid.id, amount: row.bid.amount },
  });

  return NextResponse.json({ mandate });
}
