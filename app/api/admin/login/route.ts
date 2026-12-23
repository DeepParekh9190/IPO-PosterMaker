import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  checkPassword,
  cookieOptions,
  getAdminPassword,
  isAdmin,
  sessionValue,
  usingDefaultPassword,
} from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return NextResponse.json(
    {
      authenticated: isAdmin(request),
      available: Boolean(getAdminPassword()),
      defaultPassword: usingDefaultPassword(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!getAdminPassword()) {
    return NextResponse.json({ error: "Set ADMIN_PASSWORD to enable admin." }, { status: 503 });
  }
  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (!checkPassword(password)) {
    return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
  }
  const res = NextResponse.json({ authenticated: true });
  const value = sessionValue();
  if (value) res.cookies.set(ADMIN_COOKIE, value, cookieOptions());
  return res;
}
