import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { resetAndFetchActive } from "@/lib/feed";
import { syncIposToDb } from "@/lib/ipo-sync";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { active, feed } = await resetAndFetchActive();
    let dbSynced = false;
    try {
      await syncIposToDb(feed);
      dbSynced = true;
    } catch {
      // keep the reset usable even if Neon is temporarily unreachable
    }
    return NextResponse.json(
      {
        ok: true,
        dbSynced,
        ipos: active,
        activeCount: active.length,
        totalCount: feed.ipos.length,
        fetchedAt: feed.fetchedAt,
        healthy: feed.healthy,
        fallbackUsed: feed.fallbackUsed,
        activeSource: feed.activeSource,
        reports: feed.reports,
        resetCount: feed.resetCount,
        error: feed.error,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Reset failed" },
      { status: 502 },
    );
  }
}
