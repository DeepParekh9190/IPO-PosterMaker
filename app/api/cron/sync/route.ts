import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { getIpoFeed } from "@/lib/feed";
import { syncIposToDb } from "@/lib/ipo-sync";

export const dynamic = "force-dynamic";

async function run() {
  const feed = await getIpoFeed({ fresh: true });
  const result = await syncIposToDb(feed);
  return NextResponse.json({
    ok: true,
    fetchedAt: feed.fetchedAt,
    total: feed.ipos.length,
    active: feed.activeCount,
    healthy: feed.healthy,
    ...result,
  });
}

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret && request.headers.get("authorization") === `Bearer ${secret}`) return true;
  return isAdmin(request);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return run();
}

export async function POST(request: Request) {
  return GET(request);
}
