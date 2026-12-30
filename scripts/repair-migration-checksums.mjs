import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync, backup } from "node:sqlite";

const migrationsDir = new URL("../src-tauri/migrations/", import.meta.url);
const checksum = (sql) => createHash("sha384").update(sql).digest();
const known = new Map(
  readdirSync(migrationsDir)
    .filter((file) => /^\d+_.*\.sql$/.test(file))
    .map((file) => {
      const version = Number(file.split("_")[0]);
      const sql = readFileSync(new URL(file, migrationsDir), "utf8").replaceAll("\r\n", "\n");
      const legacy = [checksum(sql.replaceAll("\n", "\r\n"))];
      // A legacy Windows build used CRLF only for the final newline of migration 1.
      if (version === 1 && sql.endsWith("\n")) legacy.push(checksum(sql.slice(0, -1) + "\r\n"));
      return [version, { canonical: checksum(sql), legacy }];
    }),
);

function pendingRepairs(db) {
  const rows = db
    .prepare("SELECT version, success, checksum FROM _sqlx_migrations ORDER BY version")
    .all();
  return rows.flatMap((row) => {
    const migration = known.get(row.version);
    const stored = Buffer.from(row.checksum);
    if (!row.success || !migration) {
      throw new Error(`Migration ${row.version} is failed or unknown; no checksums were changed.`);
    }
    if (migration.canonical.equals(stored)) return [];
    if (!migration.legacy.some((legacy) => legacy.equals(stored))) {
      throw new Error(
        `Migration ${row.version} does not match a known line-ending variant; no checksums were changed.`,
      );
    }
    return [{ version: row.version, stored, canonical: migration.canonical }];
  });
}

async function main() {
  const [path, flag, ...extra] = process.argv.slice(2);
  if (!path || (flag && flag !== "--apply") || extra.length) {
    throw new Error("Usage: node scripts/repair-migration-checksums.mjs <database path> [--apply]");
  }
  const dbPath = resolve(path);
  if (!existsSync(dbPath)) throw new Error(`Database does not exist: ${dbPath}`);

  const apply = flag === "--apply";
  const db = new DatabaseSync(dbPath, { readOnly: !apply });
  try {
    const repairs = pendingRepairs(db);
    if (!repairs.length) {
      console.log("All applied migration checksums already match.");
      return;
    }
    const versions = repairs.map(({ version }) => version).join(", ");
    if (!apply) {
      console.log(`Verified line-ending differences in migrations: ${versions}. No changes made.`);
      return;
    }

    const backupPath = `${dbPath}.${new Date().toISOString().replaceAll(":", "-")}.bak`;
    await backup(db, backupPath);
    console.log(`Database backup: ${backupPath}`);
    db.exec("BEGIN IMMEDIATE");
    try {
      const update = db.prepare(
        "UPDATE _sqlx_migrations SET checksum = ? WHERE version = ? AND checksum = ? AND success = 1",
      );
      for (const { canonical, version, stored } of repairs) {
        if (update.run(canonical, version, stored).changes !== 1) {
          throw new Error(`Migration ${version} changed during repair; close the app and retry.`);
        }
      }
      if (pendingRepairs(db).length) throw new Error("Migration history changed during repair.");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    console.log(`Repaired migration checksums: ${versions}.`);
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
