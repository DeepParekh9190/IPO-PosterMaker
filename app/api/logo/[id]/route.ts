import { resolveLogo } from "@/lib/feed";

const ALLOWED_HOSTS = new Set([
  "assets.ipopremium.in",
  "www.ipopremium.in",
  "ipowatch.in",
  "cdn.ipowatch.in",
]);

/** Same-origin proxy so the canvas can draw the logo without tainting. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ipo = await resolveLogo(id);
  const url = ipo?.logoSource;
  if (!url) return new Response("Not found", { status: 404 });

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return new Response("Invalid logo", { status: 400 });
  }
  if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname)) {
    return new Response("Logo host not allowed", { status: 400 });
  }

  try {
    const res = await fetch(target, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return new Response("No logo", { status: 404 });
    return new Response(res.body, {
      headers: {
        "content-type": res.headers.get("content-type") || "image/png",
        "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return new Response("No logo", { status: 404 });
  }
}
