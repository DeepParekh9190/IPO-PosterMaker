import { getPortalSession } from "@/lib/portal-auth";
import { getTenantBids } from "@/lib/portal-bids";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getPortalSession(request);
  if (!session) return new Response("Unauthorized", { status: 401 });
  const rows = await getTenantBids(session.tenant.id);
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = [
    "client_code", "client_name", "pan", "ipo_id", "ipo_name", "category", "quantity",
    "price_per_share", "cut_off", "amount", "status", "upi_status", "upi_id",
  ];
  const lines = [header.join(",")];
  for (const b of rows) {
    lines.push(
      [b.clientCode, b.clientName, b.clientPan, b.ipoId, b.ipoName, b.category, b.quantity,
        b.pricePerShare, b.cutOff ? "yes" : "no", b.amount, b.status, b.upiStatus, b.clientUpi]
        .map(cell)
        .join(","),
    );
  }
  return new Response(lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="ipo-bids.csv"',
    },
  });
}
