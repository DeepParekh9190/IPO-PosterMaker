import { NextResponse } from "next/server";
import { getAdminPassword, isAdmin, usingDefaultPassword } from "@/lib/admin-auth";
import { getSettings, setShowGmp } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(
    {
      ...(await getSettings()),
      available: Boolean(getAdminPassword()),
      defaultPassword: usingDefaultPassword(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let showGmp: unknown;
  try {
    const body = (await request.json()) as { showGmp?: unknown };
    showGmp = body.showGmp;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (typeof showGmp !== "boolean") {
    return NextResponse.json({ error: "showGmp must be a boolean" }, { status: 400 });
  }
  const settings = await setShowGmp(showGmp);
  return NextResponse.json({ ok: true, ...settings }, { headers: { "cache-control": "no-store" } });
}
