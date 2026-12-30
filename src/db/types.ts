export interface QueryResult {
  rowsAffected: number;
  lastInsertId?: number;
}

/**
 * Minimal SQL interface implemented by the Tauri SQL plugin's `Database` (in the app)
 * and by an in-memory `node:sqlite` adapter (in tests).
 *
 * Use numbered placeholders (`$1`, `$2`, ...). Calls may run on different pooled connections,
 * so never rely on BEGIN/COMMIT spanning multiple calls.
 */
export interface SqlClient {
  execute(sql: string, params?: unknown[]): Promise<QueryResult>;
  select<T>(sql: string, params?: unknown[]): Promise<T>;
}
