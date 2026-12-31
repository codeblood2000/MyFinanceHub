export const fieldClass =
  "bg-background w-full rounded-md border px-3 py-2 text-sm font-normal disabled:opacity-50";

export const labelClass = "block space-y-1.5 text-sm font-medium";

/**
 * Form + list screens (Accounts, Categories, Tags): on wide windows the form sits on the left,
 * the layout fills the window and only the list card's body scrolls. On narrower windows the
 * form stacks above the list and the page scrolls normally.
 * Wrap the grid in elements with `fillHeightClass`, give the form card `formCardClass`, the list
 * card `listCardClass` and the list card's content `listBodyClass`.
 */
export const fillHeightClass = "xl:flex xl:h-full xl:min-h-0 xl:flex-1 xl:flex-col";
export const formListGridClass =
  "grid gap-6 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(20rem,1fr)_minmax(0,2fr)] xl:items-start";
export const formCardClass = "order-1 xl:max-h-full xl:overflow-y-auto";
export const listCardClass = "order-2 min-w-0 xl:flex xl:max-h-full xl:flex-col xl:overflow-hidden";
export const listBodyClass = "xl:min-h-0 xl:overflow-y-auto";

/** User-facing message for repository and parsing errors (drops the "ValidationError:" prefix). */
export const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);
