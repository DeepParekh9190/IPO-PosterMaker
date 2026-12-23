import { SAMPLE_BIDS_CSV } from "@/lib/bids-import";

export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(SAMPLE_BIDS_CSV, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="bid-upload-sample.csv"',
    },
  });
}
