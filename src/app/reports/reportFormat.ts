import { currencyDecimals, DEFAULT_LOCALE, formatMoney } from "@/lib/money";

/** Distinct, colour-blind-friendly-ish series colours (Tableau 10). */
export const PALETTE = [
  "#4e79a7",
  "#f28e2b",
  "#e15759",
  "#76b7b2",
  "#59a14f",
  "#edc948",
  "#b07aa1",
  "#ff9da7",
  "#9c755f",
  "#bab0ac",
];

/** Colours for well-known series so income/expense read consistently across reports. */
const NAMED_COLORS: Record<string, string> = {
  income: "#59a14f",
  expense: "#e15759",
  transfer: "#4e79a7",
  previous: "#bab0ac",
};

export const seriesColor = (key: string, color: string | null, index: number): string =>
  color ?? NAMED_COLORS[key] ?? PALETTE[index % PALETTE.length];

/** Short axis label, e.g. 125000000 paise → "₹12.5L". */
export function compactMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat(DEFAULT_LOCALE, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(minor / 10 ** currencyDecimals(currency));
}

export const money = (minor: number, currency: string): string =>
  formatMoney(Math.round(minor), currency);

export const formatPercent = (value: number | null): string =>
  value === null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
