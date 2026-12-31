import { Params } from "@/db/sql";
import type { SqlClient } from "@/db/types";
import { isTimeDimension, type Dimension, type ReportDefinition } from "./definition";
import {
  bucketLabel,
  bucketRange,
  compareRange,
  enumerateBuckets,
  resolveTimeframe,
  type DateRange,
  type TimeframeContext,
} from "./timeframe";

/** Key used for the combined "Other" group when `topN` is set. */
export const OTHER_KEY = "__other__";
/** Category key for transfers, which have no category. */
export const TRANSFER_KEY = "transfer";

export interface ReportRow {
  /** One key per group-by field; null means "none" (uncategorised, untagged, no payee). */
  keys: (string | null)[];
  labels: string[];
  colors: (string | null)[];
  currency: string;
  /** Sum of amounts in minor units. */
  amount: number;
  count: number;
}

export interface ReportData {
  range: DateRange | null;
  rows: ReportRow[];
  /** For each time group-by field, every bucket in the range (null for other fields). */
  buckets: (string[] | null)[];
}

export interface ReportResult extends ReportData {
  definition: ReportDefinition;
  compare: ReportData | null;
  /** Currencies present, most used first. */
  currencies: string[];
}

interface DimensionSql {
  key: string;
  label: string;
  color: string;
  /** Aggregate used to pick one label per group (default MAX). */
  aggregate?: "MIN" | "MAX";
}

const NOT_TRANSFER = "t.type <> 'transfer'";

const TIME_KEY: Record<string, string> = {
  day: "t.date",
  week: "date(t.date, '-' || ((CAST(strftime('%w', t.date) AS INTEGER) + 6) % 7) || ' days')",
  month: "substr(t.date, 1, 7)",
  quarter: "substr(t.date, 1, 4) || '-Q' || ((CAST(substr(t.date, 6, 2) AS INTEGER) + 2) / 3)",
  year: "substr(t.date, 1, 4)",
};

function dimensionSql(dim: Dimension): DimensionSql {
  switch (dim) {
    case "category":
      return {
        key: `CASE WHEN ${NOT_TRANSFER} THEN CAST(COALESCE(pc.id, c.id) AS TEXT) ELSE '${TRANSFER_KEY}' END`,
        label: `CASE WHEN ${NOT_TRANSFER} THEN COALESCE(pc.name, c.name, 'Uncategorised') ELSE 'Transfers' END`,
        color: "COALESCE(pc.color, c.color)",
      };
    case "subcategory":
      return {
        key: `CASE WHEN ${NOT_TRANSFER} THEN CAST(c.id AS TEXT) ELSE '${TRANSFER_KEY}' END`,
        label: `CASE WHEN t.type = 'transfer' THEN 'Transfers'
                     WHEN c.id IS NULL THEN 'Uncategorised'
                     WHEN pc.id IS NULL THEN c.name
                     ELSE pc.name || ' › ' || c.name END`,
        color: "COALESCE(c.color, pc.color)",
      };
    case "tag":
      return { key: "CAST(g.id AS TEXT)", label: "COALESCE(g.name, 'No tag')", color: "g.color" };
    case "account":
      return { key: "CAST(a.id AS TEXT)", label: "a.name", color: "NULL" };
    case "payee":
      // MIN prefers capitalised spellings ("DMart" over "dmart") when casing differs.
      return {
        key: "LOWER(TRIM(t.payee))",
        label: "COALESCE(TRIM(t.payee), 'No payee')",
        color: "NULL",
        aggregate: "MIN",
      };
    case "type":
      return { key: "t.type", label: "t.type", color: "NULL" };
    default:
      return { key: TIME_KEY[dim], label: TIME_KEY[dim], color: "NULL" };
  }
}

/** Builds the WHERE clause shared by every report query. */
function whereClause(def: ReportDefinition, range: DateRange | null, params: Params): string[] {
  const where: string[] = [];
  if (range) {
    where.push(`t.date >= ${params.add(range.from)}`, `t.date <= ${params.add(range.to)}`);
  }
  where.push(`t.type IN (${params.addAll(def.types)})`);
  if (def.accounts.length) {
    const ids = params.addAll(def.accounts);
    where.push(`(t.account_id IN (${ids}) OR t.to_account_id IN (${ids}))`);
  }
  const { include, exclude, includeChildren } = def.categories;
  if (include.length) {
    const ids = params.addAll(include);
    where.push(
      includeChildren ? `(c.id IN (${ids}) OR c.parent_id IN (${ids}))` : `c.id IN (${ids})`,
    );
  }
  if (exclude.length) {
    // Excluding a parent always excludes its sub-categories too.
    const ids = params.addAll(exclude);
    where.push(
      `(c.id IS NULL OR (c.id NOT IN (${ids}) AND IFNULL(c.parent_id, 0) NOT IN (${ids})))`,
    );
  }
  const tags = def.tags;
  if (tags.ids.length) {
    const ids = params.addAll(tags.ids);
    const matching = `(SELECT COUNT(*) FROM transaction_tags tt
                       WHERE tt.transaction_id = t.id AND tt.tag_id IN (${ids}))`;
    if (tags.mode === "all") where.push(`${matching} = ${params.add(tags.ids.length)}`);
    else where.push(`${matching} ${tags.mode === "none" ? "= 0" : "> 0"}`);
  }
  if (tags.exclude.length) {
    where.push(`NOT EXISTS (SELECT 1 FROM transaction_tags tx
                WHERE tx.transaction_id = t.id AND tx.tag_id IN (${params.addAll(tags.exclude)}))`);
  }
  return where;
}

/** Converts a report definition into one parameterised aggregate query. */
export function buildReportQuery(
  def: ReportDefinition,
  range: DateRange | null,
): { sql: string; params: unknown[] } {
  const params = new Params();
  const dims = def.groupBy.map(dimensionSql);
  const select = dims.flatMap((d, i) => [
    `${d.key} AS k${i}`,
    `${d.aggregate ?? "MAX"}(${d.label}) AS l${i}`,
    `MAX(${d.color}) AS c${i}`,
  ]);
  const tagJoin = def.groupBy.includes("tag")
    ? `LEFT JOIN transaction_tags gt ON gt.transaction_id = t.id
       LEFT JOIN tags g ON g.id = gt.tag_id`
    : "";
  const where = whereClause(def, range, params);
  const sql = `SELECT ${select.join(", ")}, a.currency AS currency,
      SUM(t.amount) AS amount, COUNT(DISTINCT t.id) AS count
    FROM transactions t
    JOIN accounts a ON a.id = t.account_id
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN categories pc ON pc.id = c.parent_id
    ${tagJoin}
    WHERE ${where.join(" AND ")}
    GROUP BY ${dims.map((_, i) => `k${i}`).join(", ")}, a.currency`;
  return { sql, params: params.values };
}

type RawRow = Record<string, string | number | null>;

const TYPE_LABELS: Record<string, string> = {
  expense: "Expenses",
  income: "Income",
  transfer: "Transfers",
};

function toRows(def: ReportDefinition, raw: RawRow[]): ReportRow[] {
  return raw.map((row) => ({
    keys: def.groupBy.map((_, i) => (row[`k${i}`] === null ? null : String(row[`k${i}`]))),
    labels: def.groupBy.map((dim, i) => {
      const label = String(row[`l${i}`]);
      if (isTimeDimension(dim)) return bucketLabel(dim, label);
      if (dim === "type") return TYPE_LABELS[label] ?? label;
      return label;
    }),
    colors: def.groupBy.map((_, i) => (row[`c${i}`] as string | null) ?? null),
    currency: String(row.currency),
    amount: Number(row.amount),
    count: Number(row.count),
  }));
}

/** Largest groups (by total amount across currencies) of the first group-by field. */
function topKeys(rows: ReportRow[], limit: number): Set<string | null> {
  const totals = new Map<string | null, number>();
  for (const row of rows) totals.set(row.keys[0], (totals.get(row.keys[0]) ?? 0) + row.amount);
  return new Set(
    [...totals]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([key]) => key),
  );
}

/** Folds rows whose first key isn't kept into an "Other" group. */
function foldOther(rows: ReportRow[], keep: Set<string | null>): ReportRow[] {
  const result: ReportRow[] = [];
  const other = new Map<string, ReportRow>();
  for (const row of rows) {
    if (keep.has(row.keys[0])) {
      result.push(row);
      continue;
    }
    const id = JSON.stringify([row.keys.slice(1), row.currency]);
    const existing = other.get(id);
    if (existing) {
      existing.amount += row.amount;
      existing.count += row.count;
    } else {
      other.set(id, {
        ...row,
        keys: [OTHER_KEY, ...row.keys.slice(1)],
        labels: ["Other", ...row.labels.slice(1)],
        colors: [null, ...row.colors.slice(1)],
      });
    }
  }
  return [...result, ...other.values()];
}

/** Time fields ascending; other fields by total amount descending, with "Other" last. */
function sortRows(def: ReportDefinition, rows: ReportRow[]): ReportRow[] {
  const totals = def.groupBy.map((_, i) => {
    const map = new Map<string | null, number>();
    for (const row of rows) map.set(row.keys[i], (map.get(row.keys[i]) ?? 0) + row.amount);
    return map;
  });
  const compareAt = (a: ReportRow, b: ReportRow, i: number): number => {
    const [ka, kb] = [a.keys[i], b.keys[i]];
    if (ka === kb) return 0;
    if (ka === OTHER_KEY || kb === OTHER_KEY) return ka === OTHER_KEY ? 1 : -1;
    if (isTimeDimension(def.groupBy[i])) return (ka ?? "") < (kb ?? "") ? -1 : 1;
    return totals[i].get(kb)! - totals[i].get(ka)! || a.labels[i].localeCompare(b.labels[i]);
  };
  return [...rows].sort(
    (a, b) =>
      def.groupBy.reduce((acc, _, i) => acc || compareAt(a, b, i), 0) ||
      a.currency.localeCompare(b.currency),
  );
}

function bucketsFor(def: ReportDefinition, range: DateRange | null, rows: ReportRow[]) {
  return def.groupBy.map((dim, i) => {
    if (!isTimeDimension(dim)) return null;
    let span = range;
    if (!span) {
      const keys = rows.map((row) => row.keys[i]).filter((k): k is string => k !== null);
      if (!keys.length) return [];
      keys.sort();
      span = {
        from: bucketRange(dim, keys[0]).from,
        to: bucketRange(dim, keys[keys.length - 1]).to,
      };
    }
    return enumerateBuckets(dim, span);
  });
}

async function query(
  db: SqlClient,
  def: ReportDefinition,
  range: DateRange | null,
): Promise<ReportRow[]> {
  const { sql, params } = buildReportQuery(def, range);
  return toRows(def, await db.select<RawRow[]>(sql, params));
}

export async function runReport(
  db: SqlClient,
  def: ReportDefinition,
  ctx: TimeframeContext,
): Promise<ReportResult> {
  const range = resolveTimeframe(def.timeframe, ctx);
  const previousRange = compareRange(range, def.compareTo);
  let [rows, previous] = await Promise.all([
    query(db, def, range),
    previousRange ? query(db, def, previousRange) : null,
  ]);

  if (def.topN !== null && !isTimeDimension(def.groupBy[0])) {
    const keep = topKeys(rows, def.topN);
    rows = foldOther(rows, keep);
    if (previous) previous = foldOther(previous, keep);
  }

  const currencyTotals = new Map<string, number>();
  for (const row of [...rows, ...(previous ?? [])]) {
    currencyTotals.set(row.currency, (currencyTotals.get(row.currency) ?? 0) + row.count);
  }

  return {
    definition: def,
    range,
    rows: sortRows(def, rows),
    buckets: bucketsFor(def, range, rows),
    compare:
      previous && previousRange
        ? {
            range: previousRange,
            rows: sortRows(def, previous),
            buckets: bucketsFor(def, previousRange, previous),
          }
        : null,
    currencies: [...currencyTotals].sort((a, b) => b[1] - a[1]).map(([currency]) => currency),
  };
}
