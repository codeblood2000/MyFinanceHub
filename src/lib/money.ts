/**
 * Money helpers. Amounts are always integers in the currency's minor unit
 * (e.g. ₹12.50 → 1250 paise). Convert to decimals only for display/input.
 */

export const DEFAULT_CURRENCY = "INR";
export const DEFAULT_LOCALE = "en-IN";

const decimalsCache = new Map<string, number>();

/** Number of minor-unit digits for an ISO 4217 currency (INR → 2, JPY → 0). */
export function currencyDecimals(currency: string = DEFAULT_CURRENCY): number {
  let decimals = decimalsCache.get(currency);
  if (decimals === undefined) {
    decimals = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits!;
    decimalsCache.set(currency, decimals);
  }
  return decimals;
}

/**
 * Parses user input such as "1,234.50", "-12.5" or "₹ 99" into minor units without
 * floating-point arithmetic. Throws if the value is invalid or has too many decimals.
 */
export function parseMoney(input: string, currency: string = DEFAULT_CURRENCY): number {
  const decimals = currencyDecimals(currency);
  const cleaned = input.replace(/[\s,_]/g, "").replace(/^([+-]?)[^\d.+-]+/, "$1");
  const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match || (match[2] === "" && (match[3] ?? "") === "")) {
    throw new RangeError(`Invalid amount: "${input}"`);
  }
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > decimals) {
    throw new RangeError(
      `Amount "${input}" has more than ${decimals} decimal place${decimals === 1 ? "" : "s"}`,
    );
  }
  const minor = Number((whole || "0") + fraction.padEnd(decimals, "0"));
  if (!Number.isSafeInteger(minor)) throw new RangeError(`Amount "${input}" is too large`);
  return sign === "-" ? -minor : minor;
}

/** Converts minor units to a plain decimal string for input fields, e.g. 123450 → "1234.50". */
export function toDecimalString(minor: number, currency: string = DEFAULT_CURRENCY): string {
  assertMinor(minor);
  const decimals = currencyDecimals(currency);
  const digits = Math.abs(minor)
    .toString()
    .padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals);
  return `${minor < 0 ? "-" : ""}${whole}${decimals > 0 ? `.${fraction}` : ""}`;
}

/** Formats minor units for display, e.g. 12345050 → "₹1,23,450.50" (en-IN). */
export function formatMoney(
  minor: number,
  currency: string = DEFAULT_CURRENCY,
  locale: string = DEFAULT_LOCALE,
): string {
  assertMinor(minor);
  // Intl accepts a decimal string, avoiding precision loss for large values.
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    toDecimalString(minor, currency) as unknown as number,
  );
}

function assertMinor(minor: number): void {
  if (!Number.isSafeInteger(minor)) {
    throw new RangeError(`Money amounts must be safe integers in minor units, got ${minor}`);
  }
}
