import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { auditLogs, bids } from "@/lib/schema";
import { parseBidsCsv } from "@/lib/bids-import";
import { findPublishedIpo, findTenantClient } from "@/lib/portal-bids";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Upload a CSV file" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size > 2 * 1024 * 1024) {
    return NextResponse.json({ error: "CSV file is required (max 2 MB)" }, { status: 400 });
  }
  const parsed = parseBidsCsv(await file.text());
  const db = getDb()!;
  let imported = 0;
  const errors = [...parsed.errors];

  for (const row of parsed.rows) {
    const client = await findTenantClient(session.tenant.id, row.clientCode);
    if (!client) {
      errors.push(`Client "${row.clientCode}" not found in your tenant.`);
      continue;
    }
    const ipo = await findPublishedIpo(row.ipoRef);
    if (!ipo) {
      errors.push(`IPO "${row.ipoRef}" not found.`);
      continue;
    }
    const unitPrice = row.cutOff ? Number(ipo.maxPrice || 0) : Number(row.pricePerShare);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      errors.push(`No valid price for IPO "${row.ipoRef}".`);
      continue;
    }
    if (ipo.lotSize && row.quantity % ipo.lotSize !== 0) {
      errors.push(`Row ${row.clientCode}: quantity ${row.quantity} is not a multiple of lot ${ipo.lotSize}.`);
      continue;
    }
    const amount = Math.round(row.quantity * unitPrice);
    await db
      .insert(bids)
      .values({
        tenantId: session.tenant.id,
        clientId: client.id,
        ipoId: ipo.id,
        category: row.category,
        quantity: row.quantity,
        pricePerShare: Math.round(unitPrice),
        cutOff: row.cutOff,
        amount,
        status: "submitted",
      })
      .onConflictDoUpdate({
        target: [bids.tenantId, bids.clientId, bids.ipoId],
        set: {
          category: row.category,
          quantity: row.quantity,
          pricePerShare: Math.round(unitPrice),
          cutOff: row.cutOff,
          amount,
          status: "submitted",
          updatedAt: new Date(),
        },
      });
    imported += 1;
  }

  if (imported > 0) {
    await db.insert(auditLogs).values({
      tenantId: session.tenant.id,
      actorEmail: session.user.email,
      action: "bids.import",
      detail: { imported, errors: errors.length },
    });
  }
  return NextResponse.json({ imported, errors: errors.slice(0, 30), errorCount: errors.length });
}
