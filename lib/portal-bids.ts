import { and, desc, eq } from "drizzle-orm";
import { getDb } from "./db.ts";
import { asbaDocuments, bids, clients, ipos, upiMandates } from "./schema.ts";

export async function getTenantBids(tenantId: number) {
  const db = getDb()!;
  const rows = await db
    .select({
      bid: bids,
      clientCode: clients.clientCode,
      clientName: clients.name,
      clientPan: clients.pan,
      clientUpi: clients.upiId,
      ipoName: ipos.name,
      ipoStatus: ipos.status,
      ipoMaxPrice: ipos.maxPrice,
      ipoLotSize: ipos.lotSize,
    })
    .from(bids)
    .innerJoin(clients, eq(bids.clientId, clients.id))
    .innerJoin(ipos, eq(bids.ipoId, ipos.id))
    .where(eq(bids.tenantId, tenantId))
    .orderBy(desc(bids.createdAt))
    .limit(500);

  const mandates = await db.select().from(upiMandates).where(eq(upiMandates.tenantId, tenantId));
  const docs = await db
    .select({ id: asbaDocuments.id, bidId: asbaDocuments.bidId, fileName: asbaDocuments.fileName, createdAt: asbaDocuments.createdAt })
    .from(asbaDocuments)
    .where(eq(asbaDocuments.tenantId, tenantId))
    .orderBy(desc(asbaDocuments.createdAt))
    .limit(500);

  return rows.map((r) => ({
    ...r.bid,
    clientCode: r.clientCode,
    clientName: r.clientName,
    clientPan: r.clientPan,
    clientUpi: r.clientUpi,
    ipoName: r.ipoName,
    ipoStatus: r.ipoStatus,
    ipoMaxPrice: r.ipoMaxPrice,
    ipoLotSize: r.ipoLotSize,
    mandate: mandates.find((m) => m.bidId === r.bid.id) ?? null,
    document: docs.find((d) => d.bidId === r.bid.id) ?? null,
  }));
}

export async function findTenantClient(tenantId: number, clientCode: string) {
  const db = getDb()!;
  const [row] = await db
    .select()
    .from(clients)
    .where(and(eq(clients.tenantId, tenantId), eq(clients.clientCode, clientCode)))
    .limit(1);
  return row ?? null;
}

export async function findPublishedIpo(term: string) {
  const db = getDb()!;
  const rows = await db.select().from(ipos).where(eq(ipos.published, true)).limit(300);
  const needle = term.trim().toLowerCase();
  return (
    rows.find((i) => String(i.id) === needle) ||
    rows.find((i) => i.slug.toLowerCase() === needle) ||
    rows.find((i) => i.name.toLowerCase() === needle) ||
    rows.find((i) => i.name.toLowerCase().includes(needle)) ||
    null
  );
}
