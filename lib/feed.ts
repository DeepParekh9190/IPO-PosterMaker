import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { SOURCE_ORDER, type Ipo, type SourceKey } from "./ipos.ts";
import {
  activeIpos,
  fetchAllSources,
  mergeIpos,
  resolveLogoIp,
  type SourceReport,
} from "./sources.ts";

export type FeedState = {
  ipos: Ipo[];
  reports: SourceReport[];
  fetchedAt: string;
  checkedAt: string;
  healthy: boolean;
  fallbackUsed: boolean;
  activeSource: SourceKey | null;
  activeCount: number;
  resetCount: number;
  error?: string;
};

const DATA_DIR = path.join(process.cwd(), ".data");
const SNAPSHOT_FILE = path.join(DATA_DIR, "ipo-snapshot.json");
const CACHE_TTL_MS = 5 * 60 * 1000;
const CHECK_INTERVAL_MS = 60 * 1000;

let state: FeedState | null = null;
let inflight: Promise<FeedState> | null = null;
let resetCount = 0;

async function readSnapshot(): Promise<FeedState | null> {
  try {
    const raw = await readFile(SNAPSHOT_FILE, "utf8");
    const parsed = JSON.parse(raw) as FeedState;
    if (Array.isArray(parsed.ipos)) return parsed;
  } catch {
    // no snapshot yet, or read-only filesystem
  }
  return null;
}

async function writeSnapshot(next: FeedState): Promise<void> {
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(SNAPSHOT_FILE, JSON.stringify(next), "utf8");
  } catch {
    // serverless / read-only FS: in-memory cache still works
  }
}

async function clearSnapshot(): Promise<void> {
  try {
    await rm(SNAPSHOT_FILE, { force: true });
  } catch {
    // ignore
  }
}

function buildState(outcomes: Awaited<ReturnType<typeof fetchAllSources>>): FeedState {
  const reports = SOURCE_ORDER.map(
    (source) => outcomes.find((o) => o.report.source === source)?.report ?? {
      source,
      ok: false,
      count: 0,
      active: 0,
      error: "adapter missing",
      durationMs: 0,
      checkedAt: new Date().toISOString(),
    },
  );
  const groups = SOURCE_ORDER.map((source) => outcomes.find((o) => o.report.source === source)?.ipos ?? []);
  const ipos = mergeIpos(groups);
  const active = activeIpos(ipos);
  const primary = reports[0];
  const succeeded = reports.filter((r) => r.ok);
  const fallbackUsed =
    !primary.ok ||
    primary.count === 0 ||
    active.some((i) => !(i.sources ?? []).includes("ipopremium"));
  const healthy = ipos.length > 0 && (active.length > 0 || succeeded.length >= 2);
  const now = new Date().toISOString();

  return {
    ipos,
    reports,
    fetchedAt: now,
    checkedAt: now,
    healthy,
    fallbackUsed,
    activeSource: fallbackUsed ? (succeeded[0]?.source ?? null) : "ipopremium",
    activeCount: active.length,
    resetCount,
    error: healthy
      ? undefined
      : succeeded.length === 0
        ? reports.map((r) => `${r.source}: ${r.error ?? "no data"}`).join("; ")
        : "No active IPOs reported by any source",
  };
}

async function refresh(keepStaleOnFailure = true): Promise<FeedState> {
  if (inflight) return inflight;
  inflight = (async () => {
    const outcomes = await fetchAllSources();
    const next = buildState(outcomes);
    if (next.ipos.length > 0) {
      state = next;
      await writeSnapshot(next);
    } else if (keepStaleOnFailure && state?.ipos.length) {
      state = {
        ...state,
        checkedAt: next.checkedAt,
        healthy: false,
        error: next.error,
        reports: next.reports,
      };
    } else if (keepStaleOnFailure) {
      const snapshot = await readSnapshot();
      state = snapshot
        ? { ...snapshot, checkedAt: next.checkedAt, healthy: false, error: next.error, reports: next.reports }
        : next;
    } else {
      state = next;
    }
    return state!;
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/**
 * Automatic verification: returns the merged IPO feed, checking upstream health on
 * a short interval and pulling from the fallback platforms whenever the primary
 * source is missing, stale, or has no active IPOs.
 */
export async function getIpoFeed(options: { fresh?: boolean; reset?: boolean } = {}): Promise<FeedState> {
  if (options.reset) return resetPlatform();
  if (!options.fresh && state && state.ipos.length > 0) {
    const checkedMs = Date.now() - Date.parse(state.checkedAt);
    const fetchedMs = Date.now() - Date.parse(state.fetchedAt);
    if (state.healthy && checkedMs < CHECK_INTERVAL_MS && fetchedMs < CACHE_TTL_MS) {
      return state;
    }
  }
  return refresh();
}

/** Resets all platform caches and source state, then fetches from every platform. */
export async function resetPlatform(): Promise<FeedState> {
  resetCount += 1;
  state = null;
  inflight = null;
  await clearSnapshot();
  return refresh(false);
}

/** Active (open/live) IPOs only, after a full platform reset and fetch. */
export async function resetAndFetchActive(): Promise<{ active: Ipo[]; feed: FeedState }> {
  const feed = await resetPlatform();
  return { active: activeIpos(feed.ipos), feed };
}

/** Convenience wrapper returning just the merged IPO list. */
export async function fetchIpos(fresh = false): Promise<Ipo[]> {
  return (await getIpoFeed({ fresh })).ipos;
}

/** Resolves a `/api/logo/...` token against the current feed or its last snapshot. */
export async function resolveLogo(token: string): Promise<Ipo | undefined> {
  const tokens = [token];
  const current = state ?? (await readSnapshot());
  if (current) {
    const found = resolveLogoIp(tokens, current.ipos);
    if (found) return found;
  }
  const fresh = await getIpoFeed({ fresh: true });
  return resolveLogoIp(tokens, fresh.ipos);
}
