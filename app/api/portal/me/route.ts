import { NextResponse } from "next/server";
import { isDbConfigured } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getPortalSession(request);
  if (!session) {
    return NextResponse.json({ authenticated: false, dbConfigured: isDbConfigured() });
  }
  return NextResponse.json({
    authenticated: true,
    dbConfigured: true,
    user: { id: session.user.id, email: session.user.email, name: session.user.name, role: session.user.role },
    tenant: {
      id: session.tenant.id,
      name: session.tenant.name,
      slug: session.tenant.slug,
      plan: session.tenant.plan,
      showGmp: session.tenant.showGmp,
    },
  });
}
