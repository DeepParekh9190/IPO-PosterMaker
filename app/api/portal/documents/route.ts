import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { ipos } from "@/lib/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const ipoId = Number(new URL(request.url).searchParams.get("ipoId"));
  if (!Number.isInteger(ipoId) || ipoId <= 0) {
    return NextResponse.json({ error: "ipoId is required" }, { status: 400 });
  }
  const [ipo] = await getDb()!
    .select({ name: ipos.name, offerDocuments: ipos.offerDocuments })
    .from(ipos)
    .where(eq(ipos.id, ipoId))
    .limit(1);
  if (!ipo) return NextResponse.json({ error: "IPO not found" }, { status: 404 });
  return NextResponse.json({ ipoName: ipo.name, documents: ipo.offerDocuments }, { headers: { "cache-control": "no-store" } });
}
