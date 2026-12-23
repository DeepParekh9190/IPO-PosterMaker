import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { clients } from "@/lib/schema";
import { parseClientsCsv } from "@/lib/client-import";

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
  const parsed = parseClientsCsv(await file.text());
  if (parsed.rows.length === 0) {
    return NextResponse.json({ error: parsed.errors[0] || "No valid client rows", errors: parsed.errors }, { status: 400 });
  }

  const db = getDb()!;
  const existing = await db
    .select({ clientCode: clients.clientCode, pan: clients.pan })
    .from(clients)
    .where(eq(clients.tenantId, session.tenant.id));
  const knownCodes = new Set(existing.map((r) => r.clientCode.toLowerCase()));
  const knownPans = new Set(existing.map((r) => r.pan));

  let imported = 0;
  const skipped: string[] = [];
  for (const row of parsed.rows) {
    if (knownCodes.has(row.clientCode.toLowerCase()) || knownPans.has(row.pan)) {
      skipped.push(row.clientCode);
      continue;
    }
    await db.insert(clients).values({ ...row, tenantId: session.tenant.id });
    knownCodes.add(row.clientCode.toLowerCase());
    knownPans.add(row.pan);
    imported += 1;
  }

  return NextResponse.json({
    imported,
    skipped: skipped.length,
    errors: parsed.errors,
    skippedCodes: skipped,
  });
}
