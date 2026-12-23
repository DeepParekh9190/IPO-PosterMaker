import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "./db.ts";
import { adminSettings } from "./schema.ts";

export type Settings = {
  showGmp: boolean;
  updatedAt: string;
};

const DATA_DIR = path.join(process.cwd(), ".data");
const SETTINGS_FILE = path.join(DATA_DIR, "admin-settings.json");
const SETTINGS_KEY = "show_gmp";

let memory: Settings = { showGmp: true, updatedAt: new Date(0).toISOString() };

export async function getSettings(): Promise<Settings> {
  const db = getDb();
  if (db) {
    try {
      const [row] = await db
        .select()
        .from(adminSettings)
        .where(eq(adminSettings.key, SETTINGS_KEY))
        .limit(1);
      if (row && typeof (row.value as { showGmp?: unknown })?.showGmp === "boolean") {
        const value = row.value as { showGmp: boolean };
        return { showGmp: value.showGmp, updatedAt: row.updatedAt.toISOString() };
      }
    } catch {
      // fall through to local cache/file if DB is unreachable
    }
  }
  try {
    const raw = await readFile(SETTINGS_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Settings>;
    if (typeof parsed.showGmp === "boolean") {
      memory = { showGmp: parsed.showGmp, updatedAt: parsed.updatedAt || new Date(0).toISOString() };
    }
  } catch {
    // no persisted settings file yet
  }
  return { ...memory };
}

export async function setShowGmp(showGmp: boolean): Promise<Settings> {
  const next: Settings = { showGmp, updatedAt: new Date().toISOString() };
  memory = next;
  const db = getDb();
  if (db) {
    try {
      await db
        .insert(adminSettings)
        .values({ key: SETTINGS_KEY, value: { showGmp }, updatedAt: new Date(next.updatedAt) })
        .onConflictDoUpdate({
          target: adminSettings.key,
          set: { value: { showGmp }, updatedAt: new Date(next.updatedAt) },
        });
      return { ...next };
    } catch {
      // fall back to local file if DB write fails
    }
  }
  try {
    await mkdir(DATA_DIR, { recursive: true });
    const temp = `${SETTINGS_FILE}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(next), "utf8");
    await rename(temp, SETTINGS_FILE);
  } catch {
    // read-only filesystem: in-memory setting still applies
  }
  return { ...next };
}
