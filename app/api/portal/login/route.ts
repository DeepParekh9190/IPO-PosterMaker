import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { users } from "@/lib/schema";
import {
  PORTAL_COOKIE,
  sessionCookieOptions,
  signPortalSession,
  verifyPassword,
} from "@/lib/portal-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isDbConfigured()) {
    return NextResponse.json({ error: "Database is not configured" }, { status: 503 });
  }
  let email = "";
  let password = "";
  try {
    const body = (await request.json()) as { email?: unknown; password?: unknown };
    email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const db = getDb()!;
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  const res = NextResponse.json({ ok: true, userId: user.id, role: user.role, tenantId: user.tenantId });
  res.cookies.set(PORTAL_COOKIE, signPortalSession(user.id, user.tenantId, user.role), sessionCookieOptions());
  return res;
}
