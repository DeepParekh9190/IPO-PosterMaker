import { NextResponse } from "next/server";
import { getIpoFeed } from "@/lib/feed";
import { getSettings } from "@/lib/settings";
import { syncIposToDb } from "@/lib/ipo-sync";

export const dynamic = "force-dynamic";

let lastDbSyncAt = 0;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const fresh = params.has("fresh") && params.get("fresh") !== "0";
  const reset = params.get("reset") === "1";

  try {
    const feed = await getIpoFeed({ fresh, reset });
    const settings = await getSettings();
    let dbSynced = false;
    if (fresh || reset || Date.now() - lastDbSyncAt > 60_000) {
      try {
        await syncIposToDb(feed);
        lastDbSyncAt = Date.now();
        dbSynced = true;
      } catch {
        // Neon outage must never stop the public feed; in-memory cache still serves IPOs
      }
    }
    return NextResponse.json(
      {
        ipos: feed.ipos,
        fetchedAt: feed.fetchedAt,
        checkedAt: feed.checkedAt,
        healthy: feed.healthy,
        fallbackUsed: feed.fallbackUsed,
        activeSource: feed.activeSource,
        activeCount: feed.activeCount,
        reports: feed.reports,
        error: feed.error,
        settings,
        dbSynced,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Upstream unavailable" }, { status: 502 });
  }
}
