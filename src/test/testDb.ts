import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { QueryResult, SqlClient } from "@/db/types";

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../src-tauri/migrations");

export const migrationFiles = (): string[] =>
  readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

// The Tauri plugin binds `$N` by number; SQLite's `?N` does the same for node:sqlite.
const toNumbered = (sql: string) => sql.replace(/\$(\d+)/g, "?$1");
const toInput = (params: unknown[]) =>
  params.map((p) => (p === undefined ? null : p)) as SQLInputValue[];

/** In-memory SQLite database with all app migrations applied, exposed as a SqlClient. */
export function createTestDb(): SqlClient & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  for (const file of migrationFiles()) {
    raw.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  return {
    raw,
    async execute(sql: string, params: unknown[] = []): Promise<QueryResult> {
      const result = raw.prepare(toNumbered(sql)).run(...toInput(params));
      return { rowsAffected: Number(result.changes), lastInsertId: Number(result.lastInsertRowid) };
    },
    async select<T>(sql: string, params: unknown[] = []): Promise<T> {
      return raw.prepare(toNumbered(sql)).all(...toInput(params)) as T;
    },
  };
}
