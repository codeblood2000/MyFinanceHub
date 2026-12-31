import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Account } from "@/db/repositories/accounts";
import { CATEGORY_KINDS, type Category } from "@/db/repositories/categories";
import type { Tag } from "@/db/repositories/tags";
import { TRANSACTION_TYPES, type TagMatchMode } from "@/db/repositories/transactions";
import { cn } from "@/lib/utils";
import { fieldClass } from "./formStyles";
import { TagPicker } from "./TagPicker";
import { categoryLabel } from "./transactionForm";
import {
  EMPTY_FILTERS,
  PERIODS,
  countActiveFilters,
  type FilterState,
  type Period,
} from "./transactionFilters";

const compact = cn(fieldClass, "h-9 py-1.5");
const caption = "text-muted-foreground block space-y-1 text-xs font-medium";
const capitalise = (s: string) => s[0].toUpperCase() + s.slice(1);
const archivedSuffix = (archived: boolean) => (archived ? " (archived)" : "");

export function TransactionFilterBar({
  value,
  onChange,
  accounts,
  categories,
  tags,
  errors,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  errors: string[];
}) {
  const set = <K extends keyof FilterState>(key: K, v: FilterState[K]) =>
    onChange({ ...value, [key]: v });
  const byId = new Map(categories.map((c) => [c.id, c]));
  const active = countActiveFilters(value);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <label className={cn(caption, "sm:col-span-2")}>
          Search
          <input
            type="search"
            placeholder="Payee, note or category…"
            className={compact}
            value={value.search}
            onChange={(e) => set("search", e.target.value)}
          />
        </label>
        <label className={caption}>
          Period
          <select
            className={compact}
            value={value.period}
            onChange={(e) => set("period", e.target.value as Period)}
          >
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className={caption}>
          Type
          <select
            className={compact}
            value={value.type}
            onChange={(e) => set("type", e.target.value as FilterState["type"])}
          >
            <option value="">All types</option>
            {TRANSACTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {capitalise(t)}
              </option>
            ))}
          </select>
        </label>{" "}
        <label className={caption}>
          Account
          <select
            className={compact}
            value={value.accountId ?? ""}
            onChange={(e) => set("accountId", Number(e.target.value) || null)}
          >
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {archivedSuffix(a.isArchived)}
              </option>
            ))}
          </select>
        </label>
        <label className={caption}>
          Category
          <select
            className={compact}
            value={value.category}
            onChange={(e) => set("category", e.target.value)}
          >
            <option value="">All categories</option>
            <option value="none">Uncategorised</option>
            {CATEGORY_KINDS.map((kind) => (
              <optgroup key={kind} label={capitalise(kind)}>
                {categories
                  .filter((c) => c.kind === kind)
                  .map((c) => ({ c, label: categoryLabel(c, byId) }))
                  .sort((x, y) => x.label.localeCompare(y.label))
                  .map(({ c, label }) => (
                    <option key={c.id} value={c.id}>
                      {label}
                      {archivedSuffix(c.isArchived)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        {value.period === "custom" && (
          <div className={cn(caption, "grid grid-cols-2 gap-2 sm:col-span-2")}>
            <label className="space-y-1">
              From
              <input
                type="date"
                className={compact}
                value={value.from}
                max={value.to || undefined}
                onChange={(e) => set("from", e.target.value)}
              />
            </label>
            <label className="space-y-1">
              To
              <input
                type="date"
                className={compact}
                value={value.to}
                min={value.from || undefined}
                onChange={(e) => set("to", e.target.value)}
              />
            </label>
          </div>
        )}
        <div className={cn(caption, "sm:col-span-2")}>
          <span className="flex items-center justify-between">
            <label htmlFor="filter-tags">Tags</label>
            <select
              aria-label="Tag match mode"
              className="bg-transparent text-xs"
              value={value.tagMode}
              onChange={(e) => set("tagMode", e.target.value as TagMatchMode)}
            >
              <option value="any">has any</option>
              <option value="all">has all</option>
              <option value="none">has none</option>
            </select>
          </span>
          <TagPicker
            id="filter-tags"
            allowCreate={false}
            placeholder="Filter by tag…"
            tags={tags}
            value={value.tagNames}
            onChange={(tagNames) => set("tagNames", tagNames)}
          />
        </div>
        <label className={caption}>
          Min amount
          <input
            inputMode="decimal"
            placeholder="0.00"
            className={compact}
            value={value.minAmount}
            onChange={(e) => set("minAmount", e.target.value)}
          />
        </label>
        <label className={caption}>
          Max amount
          <input
            inputMode="decimal"
            placeholder="Any"
            className={compact}
            value={value.maxAmount}
            onChange={(e) => set("maxAmount", e.target.value)}
          />
        </label>
        <div className="flex items-end">
          <Button
            type="button"
            variant="outline"
            disabled={active === 0}
            onClick={() => onChange(EMPTY_FILTERS)}
          >
            <X />
            Clear filters{active ? ` (${active})` : ""}
          </Button>
        </div>
      </div>
      {errors.length > 0 && (
        <p className="text-destructive text-xs" role="alert">
          {errors.join(" · ")}
        </p>
      )}
    </div>
  );
}
