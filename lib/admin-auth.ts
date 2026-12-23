import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "ipo_studio_admin";

const SESSION_MESSAGE = "ipo-studio-admin-v1";

/** Returns null in production when ADMIN_PASSWORD is not configured, so admin is never left open publicly. */
export function getAdminPassword(): string | null {
  const configured = process.env.ADMIN_PASSWORD?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") return "190905";
  return null;
}

export function usingDefaultPassword(): boolean {
  return !process.env.ADMIN_PASSWORD?.trim() && process.env.NODE_ENV !== "production";
}

function signature(password: string): string {
  const secret = process.env.ADMIN_SECRET?.trim() || password;
  return createHmac("sha256", secret).update(SESSION_MESSAGE).digest("hex");
}

export function checkPassword(input: string): boolean {
  const password = getAdminPassword();
  if (!password) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(password);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function sessionValue(): string | null {
  const password = getAdminPassword();
  return password ? signature(password) : null;
}

export function isAdmin(request: Request): boolean {
  const expected = sessionValue();
  if (!expected) return false;
  const cookie = request.headers.get("cookie") || "";
  const match = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_COOKIE}=`));
  if (!match) return false;
  const actual = decodeURIComponent(match.slice(ADMIN_COOKIE.length + 1));
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: Boolean(process.env.VERCEL) || process.env.FORCE_SECURE_COOKIES === "true",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  };
}
