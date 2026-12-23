import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "./db.ts";
import { tenants, users } from "./schema.ts";

export const PORTAL_COOKIE = "ipo_portal";
const SESSION_DAYS = 7;

function secret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.ADMIN_SECRET?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    "dev-only-ipo-studio-secret"
  );
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const target = Buffer.from(expected, "hex");
  return actual.length === target.length && timingSafeEqual(actual, target);
}

export function signPortalSession(userId: number, tenantId: number, role: string): string {
  const payload = `${userId}.${tenantId}.${role}.${Date.now() + SESSION_DAYS * 86_400_000}`;
  const sig = createHmac("sha256", secret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

type SessionClaims = { userId: number; tenantId: number; role: string };

export function parsePortalSession(value: string): SessionClaims | null {
  const parts = value.split(".");
  if (parts.length !== 5) return null;
  const [u, t, role, exp, sig] = parts;
  const payload = `${u}.${t}.${role}.${exp}`;
  const expected = createHmac("sha256", secret()).update(payload).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const expires = Number(exp);
  if (!Number.isFinite(expires) || expires < Date.now()) return null;
  const userId = Number(u);
  const tenantId = Number(t);
  if (!Number.isInteger(userId) || !Number.isInteger(tenantId)) return null;
  return { userId, tenantId, role };
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: Boolean(process.env.VERCEL) || process.env.FORCE_SECURE_COOKIES === "true",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  };
}

export type PortalSession = {
  user: typeof users.$inferSelect;
  tenant: typeof tenants.$inferSelect;
};

export async function getPortalSession(request: Request): Promise<PortalSession | null> {
  const db = getDb();
  if (!db) return null;
  const cookie = request.headers.get("cookie") || "";
  const match = cookie
    .split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${PORTAL_COOKIE}=`));
  if (!match) return null;
  const claims = parsePortalSession(decodeURIComponent(match.slice(PORTAL_COOKIE.length + 1)));
  if (!claims) return null;
  const [row] = await db
    .select({ user: users, tenant: tenants })
    .from(users)
    .innerJoin(tenants, eq(users.tenantId, tenants.id))
    .where(and(eq(users.id, claims.userId), eq(users.tenantId, claims.tenantId), eq(users.active, true)))
    .limit(1);
  if (!row || row.tenant.status !== "active") return null;
  return row;
}
