import type { SqlClient } from "../types";

export async function getSetting(db: SqlClient, key: string): Promise<string | null> {
  const [row] = await db.select<{ value: string }[]>("SELECT value FROM settings WHERE key = $1", [
    key,
  ]);
  return row?.value ?? null;
}

export async function setSetting(db: SqlClient, key: string, value: string): Promise<void> {
  await db.execute(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

const FY_START_KEY = "financial_year_start_month";
/** April, the Indian financial year. */
export const DEFAULT_FY_START_MONTH = 4;

/** Month (1–12) the financial year starts in. */
export async function getFinancialYearStartMonth(db: SqlClient): Promise<number> {
  const month = Number(await getSetting(db, FY_START_KEY));
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : DEFAULT_FY_START_MONTH;
}

export async function setFinancialYearStartMonth(db: SqlClient, month: number): Promise<void> {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError("Month must be between 1 and 12");
  }
  await setSetting(db, FY_START_KEY, String(month));
}
