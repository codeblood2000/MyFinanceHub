import { z } from "zod";
import {
  DEFAULT_REPORT,
  reportDefinitionSchema,
  type ReportDefinition,
  type ReportDefinitionInput,
} from "@/reports/definition";
import { NotFoundError, withConstraintErrors } from "../errors";
import { NOW_SQL } from "../sql";
import type { SqlClient } from "../types";
import { parseInput } from "../validation";

export interface SavedReport {
  id: number;
  name: string;
  definition: ReportDefinition;
  /** Set when the stored definition is no longer valid; `definition` is then the default. */
  definitionError: string | null;
  /** Position on the dashboard, or null when not pinned. */
  dashboardPosition: number | null;
  createdAt: string;
  updatedAt: string;
}

const nameSchema = z.string().trim().min(1, "Name is required").max(100);

interface ReportRow {
  id: number;
  name: string;
  definition_json: string;
  dashboard_position: number | null;
  created_at: string;
  updated_at: string;
}

const SELECT_SQL = `SELECT id, name, definition_json, dashboard_position, created_at, updated_at
  FROM saved_reports`;

function mapRow(row: ReportRow): SavedReport {
  let definition = DEFAULT_REPORT;
  let definitionError: string | null = null;
  try {
    const parsed = reportDefinitionSchema.safeParse(JSON.parse(row.definition_json));
    if (parsed.success) definition = parsed.data;
    else definitionError = parsed.error.issues[0]?.message ?? "Invalid report definition";
  } catch {
    definitionError = "Invalid report definition";
  }
  return {
    id: row.id,
    name: row.name,
    definition,
    definitionError,
    dashboardPosition: row.dashboard_position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const duplicateName = (name: string) => `A report named "${name}" already exists`;

export async function listReports(db: SqlClient): Promise<SavedReport[]> {
  const rows = await db.select<ReportRow[]>(`${SELECT_SQL} ORDER BY name COLLATE NOCASE`);
  return rows.map(mapRow);
}

/** Reports pinned to the dashboard, in dashboard order. */
export async function listDashboardReports(db: SqlClient): Promise<SavedReport[]> {
  const rows = await db.select<ReportRow[]>(
    `${SELECT_SQL} WHERE dashboard_position IS NOT NULL ORDER BY dashboard_position, id`,
  );
  return rows.map(mapRow);
}

export async function getReport(db: SqlClient, id: number): Promise<SavedReport> {
  const [row] = await db.select<ReportRow[]>(`${SELECT_SQL} WHERE id = $1`, [id]);
  if (!row) throw new NotFoundError("Report", id);
  return mapRow(row);
}

export async function createReport(
  db: SqlClient,
  input: { name: string; definition: ReportDefinitionInput },
): Promise<SavedReport> {
  const name = parseInput(nameSchema, input.name);
  const definition = parseInput(reportDefinitionSchema, input.definition);
  const result = await withConstraintErrors(
    () =>
      db.execute("INSERT INTO saved_reports (name, definition_json) VALUES ($1, $2)", [
        name,
        JSON.stringify(definition),
      ]),
    { unique: duplicateName(name) },
  );
  return getReport(db, result.lastInsertId!);
}

export async function updateReport(
  db: SqlClient,
  id: number,
  update: { name?: string; definition?: ReportDefinitionInput },
): Promise<SavedReport> {
  const current = await getReport(db, id);
  const name = parseInput(nameSchema, update.name ?? current.name);
  const definition = update.definition
    ? parseInput(reportDefinitionSchema, update.definition)
    : current.definition;
  await withConstraintErrors(
    () =>
      db.execute(
        `UPDATE saved_reports SET name = $1, definition_json = $2, updated_at = ${NOW_SQL}
         WHERE id = $3`,
        [name, JSON.stringify(definition), id],
      ),
    { unique: duplicateName(name) },
  );
  return getReport(db, id);
}

/** Copies a report as "<name> (copy)", "<name> (copy 2)", ... (not pinned to the dashboard). */
export async function duplicateReport(db: SqlClient, id: number): Promise<SavedReport> {
  const source = await getReport(db, id);
  const taken = new Set(
    (await db.select<{ name: string }[]>("SELECT name FROM saved_reports")).map((r) =>
      r.name.toLowerCase(),
    ),
  );
  const base = source.name.slice(0, 85);
  let name = `${base} (copy)`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (copy ${n})`;
  return createReport(db, { name, definition: source.definition });
}

export async function deleteReport(db: SqlClient, id: number): Promise<void> {
  const result = await db.execute("DELETE FROM saved_reports WHERE id = $1", [id]);
  if (result.rowsAffected === 0) throw new NotFoundError("Report", id);
}

/** Pins a report to the end of the dashboard, or unpins it. */
export async function setReportPinned(
  db: SqlClient,
  id: number,
  pinned: boolean,
): Promise<SavedReport> {
  await getReport(db, id);
  await db.execute(
    pinned
      ? `UPDATE saved_reports SET dashboard_position =
           (SELECT IFNULL(MAX(dashboard_position), 0) + 1 FROM saved_reports)
         WHERE id = $1 AND dashboard_position IS NULL`
      : "UPDATE saved_reports SET dashboard_position = NULL WHERE id = $1",
    [id],
  );
  return getReport(db, id);
}

/** Swaps a pinned report with its neighbour on the dashboard (-1 = earlier, 1 = later). */
export async function moveDashboardReport(
  db: SqlClient,
  id: number,
  direction: -1 | 1,
): Promise<void> {
  const pinned = await listDashboardReports(db);
  const index = pinned.findIndex((r) => r.id === id);
  const other = pinned[index + direction];
  if (index < 0 || !other) return;
  const order = pinned.map((r) => r.id);
  [order[index], order[index + direction]] = [order[index + direction], order[index]];
  for (const [position, reportId] of order.entries()) {
    await db.execute("UPDATE saved_reports SET dashboard_position = $1 WHERE id = $2", [
      position + 1,
      reportId,
    ]);
  }
}
