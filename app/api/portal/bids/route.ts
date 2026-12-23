import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { auditLogs, bids } from "@/lib/schema";
import { findPublishedIpo, findTenantClient, getTenantBids } from "@/lib/portal-bids";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ bids: await getTenantBids(session.tenant.id) }, { headers: { "cache-control": "no-store" } });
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
  const clientCode = String(body.clientCode ?? "").trim();
  const ipoRef = String(body.ipoRef ?? body.ipoId ?? "").trim();
  const quantity = Number(body.quantity);
  const cutOff = Boolean(body.cutOff);
  const pricePerShare = cutOff ? null : Number(body.pricePerShare);

  const client = await findTenantClient(session.tenant.id, clientCode);
  const ipo = await findPublishedIpo(ipoRef);
  if (!client) return NextResponse.json({ error: "Client not found in your tenant" }, { status: 404 });
  if (!ipo) return NextResponse.json({ error: "IPO not found" }, { status: 404 });
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return NextResponse.json({ error: "Quantity must be a positive integer" }, { status: 400 });
  }
  const unitPrice = cutOff ? Number(ipo.maxPrice || 0) : Number(pricePerShare);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    return NextResponse.json({ error: "A valid price per share is required unless cut-off is selected" }, { status: 400 });
  }
  if (ipo.lotSize && quantity % ipo.lotSize !== 0) {
    return NextResponse.json({ error: `Quantity must be a multiple of the lot size (${ipo.lotSize})` }, { status: 400 });
  }
  const amount = quantity * unitPrice;
  const db = getDb()!;
  const [saved] = await db
    .insert(bids)
    .values({
      tenantId: session.tenant.id,
      clientId: client.id,
      ipoId: ipo.id,
      category: String(body.category || "Individual").slice(0, 40),
      quantity,
      pricePerShare: Math.round(unitPrice),
      cutOff,
      amount: Math.round(amount),
      status: "submitted",
    })
    .onConflictDoUpdate({
      target: [bids.tenantId, bids.clientId, bids.ipoId],
      set: {
        category: String(body.category || "Individual").slice(0, 40),
        quantity,
        pricePerShare: Math.round(unitPrice),
        cutOff,
        amount: Math.round(amount),
        status: "submitted",
        updatedAt: new Date(),
      },
    })
    .returning();
  await db.insert(auditLogs).values({
    tenantId: session.tenant.id,
    actorEmail: session.user.email,
    action: "bid.upsert",
    detail: { clientCode, ipo: ipo.name, quantity, amount },
  });
  return NextResponse.json({ bid: saved }, { status: 201 });
}
