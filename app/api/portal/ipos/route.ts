import { NextResponse } from "next/server";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { ipos } from "@/lib/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const onlyActive = new URL(request.url).searchParams.has("active");
  const db = getDb()!;
  const rows = await db
    .select()
    .from(ipos)
    .where(and(eq(ipos.published, true), isNotNull(ipos.lastSyncedAt)))
    .orderBy(desc(ipos.createdAt))
    .limit(200);
  const filtered = onlyActive ? rows.filter((r) => r.status === "live" || r.status === "open") : rows;
  return NextResponse.json({
    ipos: filtered.map((r) => ({ ...r, offerDocuments: r.offerDocuments ?? [] })),
  });
}
