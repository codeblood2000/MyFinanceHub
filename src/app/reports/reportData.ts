import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { getDb } from "@/db/client";
import { getFinancialYearStartMonth } from "@/db/repositories/settings";
import type { ReportDefinition } from "@/reports/definition";
import { runReport, type ReportResult } from "@/reports/query";
import { todayIso } from "../transactionForm";

/** Runs a report against the app database using today's date and the financial-year setting. */
export async function loadReport(definition: ReportDefinition): Promise<ReportResult> {
  const db = await getDb();
  const fyStartMonth = await getFinancialYearStartMonth(db);
  return runReport(db, definition, { today: todayIso(), fyStartMonth });
}

const safeFileName = (name: string) => name.replace(/[<>:"/\\|?*]+/g, "-").trim() || "report";

/** Asks where to save, then writes the CSV. Returns the path, or null if cancelled. */
export async function saveCsv(name: string, csv: string): Promise<string | null> {
  const path = await save({
    title: "Export report as CSV",
    defaultPath: `${safeFileName(name)}.csv`,
    filters: [{ name: "CSV", extensions: ["csv"] }],
  });
  if (!path) return null;
  // The byte-order mark makes Excel read the file as UTF-8 (₹, ›).
  await writeTextFile(path, `\uFEFF${csv}`);
  return path;
}
