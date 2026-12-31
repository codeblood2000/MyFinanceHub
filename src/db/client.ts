import Database from "@tauri-apps/plugin-sql";
import type { SqlClient } from "./types";

// Must match DB_URL in src-tauri/src/lib.rs (migrations are registered against it).
export const DB_URL = "sqlite:finance.db";

let dbPromise: Promise<SqlClient> | null = null;

export function getDb(): Promise<SqlClient> {
  // Forget a failed load so the next call retries instead of failing forever.
  dbPromise ??= Database.load(DB_URL).catch((err: unknown) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export interface DbHealth {
  sqliteVersion: string;
  lastOpenedAt: string;
}

/** Verifies the database can be written and read back. */
export async function checkDbHealth(): Promise<DbHealth> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.execute(
    "INSERT INTO settings (key, value) VALUES ('last_opened_at', $1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [now],
  );
  const [version] = await db.select<{ v: string }[]>("SELECT sqlite_version() AS v");
  const [opened] = await db.select<{ value: string }[]>(
    "SELECT value FROM settings WHERE key = 'last_opened_at'",
  );
  return { sqliteVersion: version.v, lastOpenedAt: opened.value };
}
