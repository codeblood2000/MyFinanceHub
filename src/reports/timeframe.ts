import type { CompareTo, Timeframe, TimeDimension } from "./definition";

/** Inclusive ISO date range (YYYY-MM-DD). */
export interface DateRange {
  from: string;
  to: string;
}

export interface TimeframeContext {
  /** Today's local date, YYYY-MM-DD. */
  today: string;
  /** Month the financial year starts in (1 = January, 4 = April). */
  fyStartMonth: number;
}

const DAY_MS = 86_400_000;

/** Builds a date from possibly out-of-range parts (month 13, day 0, ...) like `Date.UTC`. */
export const isoFromParts = (year: number, month: number, day: number): string =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

const parts = (iso: string): [number, number, number] => {
  const [y, m, d] = iso.split("-").map(Number);
  return [y, m - 1, d];
};

export const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** Resolves a timeframe to a date range; `null` means all time. */
export function resolveTimeframe(tf: Timeframe, ctx: TimeframeContext): DateRange | null {
  const [y, m] = parts(ctx.today);
  const quarterStart = m - (m % 3);
  const fyMonth = ctx.fyStartMonth - 1;
  const fyYear = m >= fyMonth ? y : y - 1;
  const months = (year: number, month: number, count: number): DateRange => ({
    from: isoFromParts(year, month, 1),
    to: isoFromParts(year, month + count, 0),
  });
  switch (tf.preset) {
    case "this_month":
      return months(y, m, 1);
    case "last_month":
      return months(y, m - 1, 1);
    case "this_quarter":
      return months(y, quarterStart, 3);
    case "last_quarter":
      return months(y, quarterStart - 3, 3);
    case "ytd":
      return { from: isoFromParts(y, 0, 1), to: ctx.today };
    case "this_year":
      return months(y, 0, 12);
    case "last_year":
      return months(y - 1, 0, 12);
    case "this_fy":
      return months(fyYear, fyMonth, 12);
    case "last_fy":
      return months(fyYear - 1, fyMonth, 12);
    case "last_12_months":
      return months(y, m - 11, 12);
    case "last_n_days":
      return { from: addDays(ctx.today, -((tf.days ?? 30) - 1)), to: ctx.today };
    case "custom":
      return tf.from && tf.to ? { from: tf.from, to: tf.to } : null;
    case "all":
      return null;
  }
}

/** Number of whole calendar months the range spans, or null if it isn't month-aligned. */
function wholeMonths(range: DateRange): number | null {
  const [fy, fm, fd] = parts(range.from);
  const [ty, tm] = parts(range.to);
  if (fd !== 1 || range.to !== isoFromParts(ty, tm + 1, 0)) return null;
  return (ty - fy) * 12 + (tm - fm) + 1;
}

function shiftMonths(range: DateRange, count: number): DateRange {
  const [fy, fm] = parts(range.from);
  const [ty, tm] = parts(range.to);
  return { from: isoFromParts(fy, fm - count, 1), to: isoFromParts(ty, tm - count + 1, 0) };
}

/** The same day one year earlier; 29 Feb becomes 28 Feb. */
function yearEarlier(iso: string): string {
  const [y, m, d] = parts(iso);
  return isoFromParts(y - 1, m, Math.min(d, new Date(Date.UTC(y - 1, m + 1, 0)).getUTCDate()));
}

/**
 * The range to compare against. Month-aligned ranges shift by whole months (so March compares
 * with February); other ranges shift by their length in days.
 */
export function compareRange(range: DateRange | null, compareTo: CompareTo): DateRange | null {
  if (!range || compareTo === "none") return null;
  const monthCount = wholeMonths(range);
  if (compareTo === "previous_year") {
    return monthCount
      ? shiftMonths(range, 12)
      : { from: yearEarlier(range.from), to: yearEarlier(range.to) };
  }
  if (monthCount) return shiftMonths(range, monthCount);
  const length = daysBetween(range.from, range.to) + 1;
  return { from: addDays(range.from, -length), to: addDays(range.from, -1) };
}

/** Key of the bucket containing `date`. Must match the SQL expressions in the query builder. */
export function bucketKey(dim: TimeDimension, date: string): string {
  switch (dim) {
    case "day":
      return date;
    case "week": {
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      return addDays(date, -((weekday + 6) % 7));
    }
    case "month":
      return date.slice(0, 7);
    case "quarter":
      return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) + 2) / 3)}`;
    case "year":
      return date.slice(0, 4);
  }
}

/** Inclusive date range covered by a bucket key. */
export function bucketRange(dim: TimeDimension, key: string): DateRange {
  switch (dim) {
    case "day":
      return { from: key, to: key };
    case "week":
      return { from: key, to: addDays(key, 6) };
    case "month": {
      const [y, m] = key.split("-").map(Number);
      return { from: isoFromParts(y, m - 1, 1), to: isoFromParts(y, m, 0) };
    }
    case "quarter": {
      const y = Number(key.slice(0, 4));
      const q = Number(key.slice(6));
      return { from: isoFromParts(y, (q - 1) * 3, 1), to: isoFromParts(y, q * 3, 0) };
    }
    case "year": {
      const y = Number(key);
      return { from: isoFromParts(y, 0, 1), to: isoFromParts(y, 11, 31) };
    }
  }
}

/** Upper bound on generated buckets so a long daily range doesn't produce huge charts. */
export const MAX_BUCKETS = 750;

/** Every bucket key from `range.from` to `range.to`, or null if there would be too many. */
export function enumerateBuckets(dim: TimeDimension, range: DateRange): string[] | null {
  const keys: string[] = [];
  let key = bucketKey(dim, range.from);
  const last = bucketKey(dim, range.to);
  while (key <= last) {
    keys.push(key);
    if (keys.length > MAX_BUCKETS) return null;
    key = bucketKey(dim, addDays(bucketRange(dim, key).to, 1));
  }
  return keys;
}

const monthFormat = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dayFormat = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

export function bucketLabel(dim: TimeDimension, key: string): string {
  switch (dim) {
    case "day":
      return dayFormat.format(asDate(key));
    case "week":
      return `Week of ${dayFormat.format(asDate(key))}`;
    case "month":
      return monthFormat.format(asDate(`${key}-01`));
    case "quarter":
      return `${key.slice(5)} ${key.slice(0, 4)}`;
    case "year":
      return key;
  }
}

export function formatRange(range: DateRange | null): string {
  if (!range) return "All time";
  return `${dayFormat.format(asDate(range.from))} – ${dayFormat.format(asDate(range.to))}`;
}
