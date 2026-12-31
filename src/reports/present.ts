import { toDecimalString } from "@/lib/money";
import { DIMENSIONS, isTimeDimension, labelOf } from "./definition";
import type { ReportResult, ReportRow } from "./query";
import { bucketLabel, formatRange } from "./timeframe";

export const NONE_KEY = "__none__";
export const CURRENT_SERIES = "current";
export const PREVIOUS_SERIES = "previous";

export interface ChartSeries {
  key: string;
  label: string;
  color: string | null;
  /** Second group-by key this series represents (undefined for current/previous series). */
  groupKey?: string | null;
}

export interface ChartPoint {
  /** First group-by key, used for drill-down. */
  key: string | null;
  label: string;
  color: string | null;
  values: Record<string, number>;
}

export interface ChartData {
  points: ChartPoint[];
  series: ChartSeries[];
}

const seriesId = (key: string | null) => key ?? NONE_KEY;

interface Group {
  key: string | null;
  label: string;
  color: string | null;
}

/** Distinct groups of one field in row order, or every bucket for time fields. */
function groupsAt(result: ReportResult, rows: ReportRow[], index: number): Group[] {
  const dim = result.definition.groupBy[index];
  const buckets = result.buckets[index];
  if (isTimeDimension(dim) && buckets) {
    return buckets.map((key) => ({ key, label: bucketLabel(dim, key), color: null }));
  }
  const totals = new Map<string | null, Group & { total: number }>();
  for (const row of rows) {
    const existing = totals.get(row.keys[index]);
    if (existing) existing.total += row.amount;
    else {
      totals.set(row.keys[index], {
        key: row.keys[index],
        label: row.labels[index],
        color: row.colors[index],
        total: row.amount,
      });
    }
  }
  const groups = [...totals.values()];
  // The first field is already in report order; order the second by total.
  if (index > 0 && !isTimeDimension(dim)) groups.sort((a, b) => b.total - a.total);
  return groups;
}

/** Matches compare-period rows to current rows: time fields by bucket position, others by key. */
function alignKey(result: ReportResult, row: ReportRow, previous: boolean): string {
  return JSON.stringify(
    row.keys.map((key, i) => {
      const buckets = previous ? result.compare?.buckets[i] : result.buckets[i];
      return buckets && key !== null ? `#${buckets.indexOf(key)}` : key;
    }),
  );
}

/** Converts a report into chart points (first field) and series (second field or periods). */
export function chartData(result: ReportResult, currency: string): ChartData {
  const def = result.definition;
  const rows = result.rows.filter((row) => row.currency === currency);
  const points: ChartPoint[] = groupsAt(result, rows, 0).map((group) => ({
    ...group,
    values: {},
  }));
  const pointIndex = new Map(points.map((point, i) => [point.key, i]));

  let series: ChartSeries[];
  if (def.groupBy.length > 1) {
    series = groupsAt(result, rows, 1).map((group) => ({
      key: seriesId(group.key),
      label: group.label,
      color: group.color,
      groupKey: group.key,
    }));
    for (const row of rows) {
      const point = points[pointIndex.get(row.keys[0])!];
      if (point) point.values[seriesId(row.keys[1])] = row.amount;
    }
  } else {
    series = [{ key: CURRENT_SERIES, label: formatRange(result.range), color: null }];
    for (const row of rows) {
      const point = points[pointIndex.get(row.keys[0])!];
      if (point) point.values[CURRENT_SERIES] = row.amount;
    }
    if (result.compare) {
      series.push({ key: PREVIOUS_SERIES, label: formatRange(result.compare.range), color: null });
      const byAlign = new Map(
        points.map((point) => [alignKey(result, { keys: [point.key] } as ReportRow, false), point]),
      );
      for (const row of result.compare.rows) {
        if (row.currency !== currency) continue;
        const point = byAlign.get(alignKey(result, row, true));
        if (point) point.values[PREVIOUS_SERIES] = row.amount;
      }
    }
  }
  for (const point of points) {
    for (const s of series) point.values[s.key] ??= 0;
  }
  return { points, series };
}

export interface TableRow {
  keys: (string | null)[];
  labels: string[];
  amount: number;
  count: number;
  /** Amount in the comparison period, or null when not comparing. */
  previous: number | null;
}

/** Report rows for one currency, joined with the comparison period when there is one. */
export function tableRows(result: ReportResult, currency: string): TableRow[] {
  const current = result.rows.filter((row) => row.currency === currency);
  if (!result.compare) {
    return current.map(({ keys, labels, amount, count }) => ({
      keys,
      labels,
      amount,
      count,
      previous: null,
    }));
  }
  const rows = new Map<string, TableRow>();
  for (const { keys, labels, amount, count } of current) {
    rows.set(alignKey(result, { keys } as ReportRow, false), {
      keys,
      labels,
      amount,
      count,
      previous: 0,
    });
  }
  const def = result.definition;
  for (const row of result.compare.rows) {
    if (row.currency !== currency) continue;
    const id = alignKey(result, row, true);
    const existing = rows.get(id);
    if (existing) {
      existing.previous = row.amount;
      continue;
    }
    // Show compare-only time buckets under the matching current bucket.
    const keys = row.keys.map((key, i) => {
      const buckets = result.compare!.buckets[i];
      const position = buckets && key !== null ? buckets.indexOf(key) : -1;
      return position >= 0 ? (result.buckets[i]?.[position] ?? key) : key;
    });
    const labels = keys.map((key, i) => {
      const dim = def.groupBy[i];
      return isTimeDimension(dim) && key !== null ? bucketLabel(dim, key) : row.labels[i];
    });
    rows.set(id, { keys, labels, amount: 0, count: 0, previous: row.amount });
  }
  return [...rows.values()];
}

/** Percentage change from `previous` to `current`, or null when there is no baseline. */
export const percentChange = (current: number, previous: number | null): number | null =>
  previous ? ((current - previous) / previous) * 100 : null;

const csvCell = (value: string | number): string => {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows: (string | number)[][]): string =>
  rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";

/** CSV of every currency in the report, one row per group. Amounts are plain decimals. */
export function reportCsv(result: ReportResult): string {
  const def = result.definition;
  const header = [
    ...def.groupBy.map((dim) => labelOf(DIMENSIONS, dim)),
    "Currency",
    "Amount",
    "Transactions",
  ];
  if (result.compare) header.push("Previous amount", "Change", "Change %");
  const lines: (string | number)[][] = [header];
  for (const currency of result.currencies) {
    for (const row of tableRows(result, currency)) {
      const line: (string | number)[] = [
        ...row.labels,
        currency,
        toDecimalString(row.amount, currency),
        row.count,
      ];
      if (row.previous !== null) {
        const pct = percentChange(row.amount, row.previous);
        line.push(
          toDecimalString(row.previous, currency),
          toDecimalString(row.amount - row.previous, currency),
          pct === null ? "" : pct.toFixed(1),
        );
      }
      lines.push(line);
    }
  }
  return toCsv(lines);
}
