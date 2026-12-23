import { NextResponse } from "next/server";
import { PORTAL_COOKIE, sessionCookieOptions } from "@/lib/portal-auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PORTAL_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return res;
}
