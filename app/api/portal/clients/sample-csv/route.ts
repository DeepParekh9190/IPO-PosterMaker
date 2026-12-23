import { SAMPLE_CSV } from "@/lib/client-import";

export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(SAMPLE_CSV, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="client-master-sample.csv"',
    },
  });
}
