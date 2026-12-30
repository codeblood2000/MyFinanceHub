export const fieldClass =
  "bg-background w-full rounded-md border px-3 py-2 text-sm font-normal disabled:opacity-50";

export const labelClass = "block space-y-1.5 text-sm font-medium";

/** User-facing message for repository and parsing errors (drops the "ValidationError:" prefix). */
export const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);
