import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { asbaDocuments, auditLogs, bids, clients, ipos } from "@/lib/schema";
import { buildAsbaPdf } from "@/lib/asba-pdf";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const db = getDb()!;
  let client: typeof clients.$inferSelect | undefined;
  let ipo: typeof ipos.$inferSelect | undefined;
  let bid: typeof bids.$inferSelect | undefined;
  let quantity = Number(body.quantity);
  let pricePerShare = Number(body.pricePerShare);
  let cutOff = Boolean(body.cutOff);
  let category = String(body.category || "Individual");

  if (body.bidId) {
    const bidId = Number(body.bidId);
    if (!Number.isInteger(bidId) || bidId <= 0) {
      return NextResponse.json({ error: "Invalid bidId" }, { status: 400 });
    }
    const [row] = await db
      .select({ bid: bids, client: clients, ipo: ipos })
      .from(bids)
      .innerJoin(clients, eq(bids.clientId, clients.id))
      .innerJoin(ipos, eq(bids.ipoId, ipos.id))
      .where(and(eq(bids.id, Number(body.bidId)), eq(bids.tenantId, session.tenant.id)))
      .limit(1);
    if (!row) return NextResponse.json({ error: "Bid not found" }, { status: 404 });
    ({ bid, client, ipo } = row);
    quantity = Number.isFinite(Number(body.quantity)) && Number(body.quantity) > 0 ? Number(body.quantity) : row.bid.quantity;
    pricePerShare = row.bid.cutOff ? Number(row.ipo.maxPrice || 0) : row.bid.pricePerShare;
    cutOff = row.bid.cutOff;
    category = row.bid.category;
  } else {
    const clientId = Number(body.clientId);
    const ipoId = Number(body.ipoId);
    if (!Number.isInteger(clientId) || clientId <= 0 || !Number.isInteger(ipoId) || ipoId <= 0) {
      return NextResponse.json({ error: "bidId or clientId and ipoId are required" }, { status: 400 });
    }
    [client] = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.tenantId, session.tenant.id)))
      .limit(1);
    [ipo] = await db.select().from(ipos).where(eq(ipos.id, ipoId)).limit(1);
    if (!client) return NextResponse.json({ error: "Client not found in your tenant" }, { status: 404 });
    if (!ipo) return NextResponse.json({ error: "IPO not found" }, { status: 404 });
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return NextResponse.json({ error: "Enter a positive share quantity" }, { status: 400 });
    }
    if (!cutOff && (!Number.isFinite(pricePerShare) || pricePerShare <= 0)) {
      return NextResponse.json({ error: "Enter a valid price per share or choose cut-off" }, { status: 400 });
    }
  }

  const unitPrice = cutOff ? Number(ipo.maxPrice || 0) : Math.round(pricePerShare);
  if (unitPrice <= 0) return NextResponse.json({ error: "IPO price is not available" }, { status: 400 });
  const amount = Math.round(quantity * unitPrice);
  const priceBand =
    ipo.minPrice && ipo.maxPrice
      ? `Rs.${ipo.minPrice} - Rs.${ipo.maxPrice}`
      : ipo.maxPrice
        ? `Rs.${ipo.maxPrice}`
        : "TBA";

  const pdf = await buildAsbaPdf({
    tenantName: session.tenant.name,
    clientCode: client.clientCode,
    clientName: client.name,
    pan: client.pan,
    dpId: client.dpId,
    bankName: client.bankName,
    upiId: client.upiId,
    ipoName: ipo.name,
    board: ipo.board,
    priceBand,
    lotSize: ipo.lotSize,
    openDate: ipo.openDate,
    closeDate: ipo.closeDate,
    category,
    quantity,
    pricePerShare: unitPrice,
    cutOff,
    amount,
    generatedAt: new Date(),
  });

  const safeClient = client.clientCode.replace(/[^A-Za-z0-9_-]/g, "");
  const safeIpo = (ipo.slug || String(ipo.id)).replace(/[^A-Za-z0-9_-]/g, "");
  const fileName = `ASBA-${safeClient}-${safeIpo}.pdf`;
  const [doc] = await db
    .insert(asbaDocuments)
    .values({
      tenantId: session.tenant.id,
      clientId: client.id,
      ipoId: ipo.id,
      bidId: bid?.id ?? null,
      fileName,
      pdfBase64: pdf.toString("base64"),
    })
    .returning({ id: asbaDocuments.id });

  await db.insert(auditLogs).values({
    tenantId: session.tenant.id,
    actorEmail: session.user.email,
    action: "asba.generate",
    detail: { clientCode: client.clientCode, ipo: ipo.name, amount },
  });

  return NextResponse.json({ id: doc.id, fileName, downloadUrl: `/api/portal/asba/${doc.id}` });
}
