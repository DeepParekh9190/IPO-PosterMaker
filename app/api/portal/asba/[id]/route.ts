import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getPortalSession } from "@/lib/portal-auth";
import { asbaDocuments } from "@/lib/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getPortalSession(request);
  if (!session) return new Response("Unauthorized", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [doc] = await getDb()!
    .select()
    .from(asbaDocuments)
    .where(and(eq(asbaDocuments.id, id), eq(asbaDocuments.tenantId, session.tenant.id)))
    .limit(1);
  if (!doc) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(doc.pdfBase64, "base64"), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${doc.fileName}"`,
      "cache-control": "no-store",
    },
  });
}
