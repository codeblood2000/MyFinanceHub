import type { Account } from "@/db/repositories/accounts";
import type { Tag } from "@/db/repositories/tags";
import type {
  TagMatchMode,
  TransactionFilter,
  TransactionType,
} from "@/db/repositories/transactions";
import { DEFAULT_CURRENCY, parseMoney } from "@/lib/money";

export const PERIODS = [
  { id: "all", label: "All time" },
  { id: "this-month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "last-30-days", label: "Last 30 days" },
  { id: "this-year", label: "This year" },
  { id: "last-year", label: "Last year" },
  { id: "custom", label: "Custom range" },
] as const;
export type Period = (typeof PERIODS)[number]["id"];

export interface FilterState {
  search: string;
  period: Period;
  /** YYYY-MM-DD or "" (only used when period is "custom"). */
  from: string;
  to: string;
  type: TransactionType | "";
  accountId: number | null;
  /** "" = any, "none" = uncategorised, otherwise a category id. */
  category: string;
  tagNames: string[];
  tagMode: TagMatchMode;
  /** Decimal strings as typed, e.g. "1,000". */
  minAmount: string;
  maxAmount: string;
}

export const EMPTY_FILTERS: FilterState = {
  search: "",
  period: "all",
  from: "",
  to: "",
  type: "",
  accountId: null,
  category: "",
  tagNames: [],
  tagMode: "any",
  minAmount: "",
  maxAmount: "",
};

const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

/** Inclusive date range for a preset relative to `today` (YYYY-MM-DD). */
export function periodRange(period: Period, today: string): { from: string; to: string } | null {
  const [y, m, d] = today.split("-").map(Number);
  const month = m - 1;
  switch (period) {
    case "this-month":
      return { from: iso(y, month, 1), to: iso(y, month + 1, 0) };
    case "last-month":
      return { from: iso(y, month - 1, 1), to: iso(y, month, 0) };
    case "last-30-days":
      return { from: iso(y, month, d - 29), to: today };
    case "this-year":
      return { from: iso(y, 0, 1), to: iso(y, 11, 31) };
    case "last-year":
      return { from: iso(y - 1, 0, 1), to: iso(y - 1, 11, 31) };
    default:
      return null;
  }
}

export function countActiveFilters(state: FilterState): number {
  return [
    state.search.trim(),
    state.period !== "all" && (state.period !== "custom" || state.from || state.to),
    state.type,
    state.accountId !== null,
    state.category,
    state.tagNames.length,
    state.minAmount.trim() || state.maxAmount.trim(),
  ].filter(Boolean).length;
}

/**
 * Converts the filter bar state to a repository filter. Invalid amounts are reported in
 * `errors` and ignored rather than blocking the rest of the filter.
 */
export function toRepositoryFilter(
  state: FilterState,
  { today, accounts, tags }: { today: string; accounts: Account[]; tags: Tag[] },
): { filter: TransactionFilter; errors: string[] } {
  const filter: TransactionFilter = { limit: null };
  const errors: string[] = [];

  if (state.search.trim()) filter.search = state.search.trim();
  const range =
    state.period === "custom"
      ? { from: state.from, to: state.to }
      : periodRange(state.period, today);
  if (range?.from) filter.from = range.from;
  if (range?.to) filter.to = range.to;
  if (state.type) filter.type = state.type;
  if (state.accountId !== null) filter.accountId = state.accountId;
  if (state.category === "none") filter.uncategorised = true;
  else if (state.category) filter.categoryId = Number(state.category);

  if (state.tagNames.length) {
    const byName = new Map(tags.map((t) => [t.name.toLowerCase(), t.id]));
    filter.tagIds = state.tagNames.flatMap((name) => byName.get(name.toLowerCase()) ?? []);
    filter.tagMode = state.tagMode;
  }

  const currency = accounts.find((a) => a.id === state.accountId)?.currency ?? DEFAULT_CURRENCY;
  for (const [key, label] of [
    ["minAmount", "Minimum amount"],
    ["maxAmount", "Maximum amount"],
  ] as const) {
    const text = state[key].trim();
    if (!text) continue;
    try {
      const value = parseMoney(text, currency);
      if (value < 0) throw new RangeError("must not be negative");
      filter[key] = value;
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { filter, errors };
}
