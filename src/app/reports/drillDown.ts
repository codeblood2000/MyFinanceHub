import type { Tag } from "@/db/repositories/tags";
import { isTimeDimension, type ReportDefinition } from "@/reports/definition";
import { OTHER_KEY, TRANSFER_KEY } from "@/reports/query";
import { bucketRange, type DateRange } from "@/reports/timeframe";
import { EMPTY_FILTERS, type FilterState } from "../transactionFilters";

export interface DrillDown {
  filters: FilterState;
  /** True when some report filters can't be expressed on the Transactions page. */
  approximate: boolean;
}

const intersect = (a: DateRange | null, b: DateRange): DateRange =>
  a ? { from: a.from > b.from ? a.from : b.from, to: a.to < b.to ? a.to : b.to } : b;

/**
 * Transactions-page filters showing the transactions behind one report group.
 * `keys`/`labels` hold the clicked group's value for each group-by field (undefined = all).
 */
export function drillDownFilters(
  def: ReportDefinition,
  range: DateRange | null,
  keys: (string | null | undefined)[],
  labels: (string | undefined)[],
  tags: Tag[],
): DrillDown {
  const filters: FilterState = { ...EMPTY_FILTERS };
  let approximate = false;
  let dates = range;
  let type: FilterState["type"] = def.types.length === 1 ? def.types[0] : "";
  let accountId: number | null = def.accounts.length === 1 ? def.accounts[0] : null;
  let category =
    def.categories.include.length === 1 && def.categories.includeChildren
      ? String(def.categories.include[0])
      : "";
  const tagNames = new Map(tags.map((t) => [t.id, t.name]));
  let tagFilter = {
    names: def.tags.ids.flatMap((id) => tagNames.get(id) ?? []),
    mode: def.tags.mode,
  };

  def.groupBy.forEach((dim, i) => {
    const key = keys[i];
    if (key === undefined) return;
    if (key === OTHER_KEY) {
      approximate = true;
      return;
    }
    if (isTimeDimension(dim)) {
      if (key !== null) dates = intersect(dates, bucketRange(dim, key));
      return;
    }
    switch (dim) {
      case "type":
        type = key as FilterState["type"];
        break;
      case "account":
        accountId = Number(key);
        break;
      case "category":
      case "subcategory":
        if (key === TRANSFER_KEY) {
          type = "transfer";
          category = "";
        } else {
          category = key ?? "none";
        }
        break;
      case "tag":
        if (key === null) approximate = true;
        else tagFilter = { names: [labels[i] ?? ""], mode: "any" };
        break;
      case "payee":
        if (key === null) approximate = true;
        else filters.search = labels[i] ?? key;
        break;
    }
  });

  const { categories, tags: tagDef, accounts, types } = def;
  approximate ||=
    (types.length > 1 && !type) ||
    accounts.length > 1 ||
    categories.include.length > 1 ||
    (categories.include.length === 1 && !categories.includeChildren) ||
    categories.exclude.length > 0 ||
    tagDef.exclude.length > 0 ||
    (def.groupBy.includes("tag") && tagDef.ids.length > 0);

  if (dates) Object.assign(filters, { period: "custom", from: dates.from, to: dates.to });
  return {
    filters: {
      ...filters,
      type,
      accountId,
      category,
      tagNames: tagFilter.names,
      tagMode: tagFilter.mode,
    },
    approximate,
  };
}
