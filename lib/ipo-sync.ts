import { and, eq, isNotNull, lt } from "drizzle-orm";
import { getDb, isDbConfigured } from "./db.ts";
import { parsePriceBand, type Ipo, type SourceKey } from "./ipos.ts";
import { formattedDateToIso } from "./sources.ts";
import { ipos, sourceHealthLogs } from "./schema.ts";
import { syncOfferDocsToDb } from "./offer-docs.ts";
import type { FeedState } from "./feed.ts";

const isoOrNull = (formatted: string) => formattedDateToIso(formatted);

export function toIpoRow(ipo: Ipo) {
  const band = parsePriceBand(ipo.priceBand);
  const crores = Number.parseFloat(ipo.issueSize.replace(/[^0-9.]/g, ""));
  return {
    source: ipo.source ?? "ipopremium",
    externalId: ipo.externalId ?? String(ipo.id),
    name: ipo.name,
    slug: ipo.slug || String(ipo.id),
    board: ipo.board,
    status: ipo.status === "live" ? "live" : ipo.status,
    minPrice: band.min != null ? Math.round(band.min) : null,
    maxPrice: band.max != null ? Math.round(band.max) : null,
    lotSize: ipo.lot,
    gmp: ipo.gmp != null ? Math.round(ipo.gmp) : null,
    issueSizeCr: Number.isFinite(crores) && crores > 0 ? String(crores) : null,
    openDate: isoOrNull(ipo.open),
    closeDate: isoOrNull(ipo.close),
    allotmentDate: isoOrNull(ipo.allotment),
    listingDate: isoOrNull(ipo.listing),
    logoUrl: ipo.logoSource || null,
    sourceUrl: ipo.sourceUrl,
    lastSyncedAt: new Date(),
    updatedAt: new Date(),
  };
}

/** Upserts the merged platform feed into Neon's shared `ipos` catalogue. */
export async function syncIposToDb(
  feed: FeedState,
): Promise<{ upserted: number; skippedLocked: number; officialDocs: number }> {
  const db = getDb();
  if (!db) return { upserted: 0, skippedLocked: 0, officialDocs: 0 };

  const existing = await db.select().from(ipos);
  const bySourceId = new Map(existing.map((r) => [`${r.source}:${r.externalId}`, { id: r.id, locked: r.locked }]));
  const slugs = new Map(existing.map((r) => [r.slug, `${r.source}:${r.externalId}`]));

  let upserted = 0;
  let skippedLocked = 0;
  const syncedAt = new Date();

  for (const ipo of feed.ipos) {
    const row = { ...toIpoRow(ipo), lastSyncedAt: syncedAt, updatedAt: syncedAt };
    const key = `${row.source}:${row.externalId}`;
    const current = bySourceId.get(key);
    if (current?.locked) {
      skippedLocked += 1;
      continue;
    }
    let slug = row.slug;
    const slugOwner = slugs.get(slug);
    if (slugOwner && slugOwner !== key) {
      slug = `${row.slug}-${row.source}`.slice(0, 180);
    }
    const values = { ...row, slug };
    if (current) {
      await db.update(ipos).set(values).where(eq(ipos.id, current.id));
    } else {
      await db.insert(ipos).values(values);
    }
    slugs.set(slug, key);
    bySourceId.set(key, { id: current?.id ?? 0, locked: false });
    upserted += 1;
  }

  // Rows that disappeared from every platform are unpublished, unless a human locked them.
  await db
    .update(ipos)
    .set({ published: false, updatedAt: syncedAt })
    .where(
      and(
        eq(ipos.published, true),
        eq(ipos.locked, false),
        isNotNull(ipos.lastSyncedAt),
        lt(ipos.lastSyncedAt, syncedAt),
      ),
    );

  await db.insert(sourceHealthLogs).values(
    feed.reports.map((r) => ({
      source: r.source as SourceKey,
      ok: r.ok,
      count: r.count,
      active: r.active,
      durationMs: r.durationMs,
      error: r.error ?? null,
      checkedAt: new Date(r.checkedAt),
    })),
  );

  let officialDocs = 0;
  try {
    officialDocs = (await syncOfferDocsToDb()).documents;
  } catch {
    // NSE/BSE document feeds are best-effort; catalogue sync still succeeds
  }

  return { upserted, skippedLocked, officialDocs };
}

export async function getActiveIposFromDb(limit = 100) {
  const db = getDb();
  if (!db) return [];
  return db
    .select()
    .from(ipos)
    .where(and(eq(ipos.published, true)))
    .limit(limit);
}
