import { X } from "lucide-react";
import type { Account } from "@/db/repositories/accounts";
import type { Category } from "@/db/repositories/categories";
import type { Tag } from "@/db/repositories/tags";
import { TRANSACTION_TYPES, type TransactionType } from "@/db/repositories/transactions";
import {
  CHART_TYPES,
  COMPARE_OPTIONS,
  DIMENSIONS,
  TIMEFRAME_PRESETS,
  isTimeDimension,
  type ChartType,
  type CompareTo,
  type Dimension,
  type ReportDefinition,
  type TimeframePreset,
} from "@/reports/definition";
import { cn } from "@/lib/utils";
import { fieldClass } from "../formStyles";
import { TagPicker } from "../TagPicker";
import { categoryLabel } from "../transactionForm";

const compact = cn(fieldClass, "h-9 py-1.5");
const caption = "text-muted-foreground block space-y-1 text-xs font-medium";
const TYPE_LABELS: Record<TransactionType, string> = {
  expense: "Expenses",
  income: "Income",
  transfer: "Transfers",
};

interface Option {
  id: number;
  label: string;
}

/** Select-to-add list with removable chips. */
function MultiSelect({
  label,
  options,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  options: Option[];
  value: number[];
  onChange: (ids: number[]) => void;
  placeholder: string;
}) {
  const byId = new Map(options.map((o) => [o.id, o.label]));
  const remaining = options.filter((o) => !value.includes(o.id));
  return (
    <div className={caption}>
      <label className="block space-y-1">
        {label}
        <select
          className={compact}
          value=""
          onChange={(e) => e.target.value && onChange([...value, Number(e.target.value)])}
        >
          <option value="">{value.length ? "Add another…" : placeholder}</option>
          {remaining.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1 pt-1" aria-label={`Selected ${label.toLowerCase()}`}>
          {value.map((id) => (
            <li
              key={id}
              className="bg-muted text-foreground flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs"
            >
              {byId.get(id) ?? `#${id}`}
              <button
                type="button"
                className="hover:bg-background rounded-full p-0.5"
                aria-label={`Remove ${byId.get(id) ?? id}`}
                onClick={() => onChange(value.filter((v) => v !== id))}
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ReportBuilder({
  value,
  onChange,
  accounts,
  categories,
  tags,
  errors,
}: {
  value: ReportDefinition;
  onChange: (next: ReportDefinition) => void;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  errors: string[];
}) {
  const set = <K extends keyof ReportDefinition>(key: K, v: ReportDefinition[K]) =>
    onChange({ ...value, [key]: v });
  const byCategoryId = new Map(categories.map((c) => [c.id, c]));
  const categoryOptions = categories
    .filter((c) => value.types.includes(c.kind))
    .map((c) => ({
      id: c.id,
      label: `${categoryLabel(c, byCategoryId)}${c.isArchived ? " (archived)" : ""}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const accountOptions = accounts.map((a) => ({
    id: a.id,
    label: `${a.name}${a.isArchived ? " (archived)" : ""}`,
  }));
  const tagIdsByName = new Map(tags.map((t) => [t.name.toLowerCase(), t.id]));
  const tagNames = (ids: number[]) => tags.filter((t) => ids.includes(t.id)).map((t) => t.name);
  const tagIds = (names: string[]) =>
    names.flatMap((name) => tagIdsByName.get(name.toLowerCase()) ?? []);

  const [primary, secondary] = value.groupBy;
  const mixesIncomeAndExpense =
    value.types.includes("income") &&
    value.types.includes("expense") &&
    !value.groupBy.includes("type");

  const toggleType = (type: TransactionType, on: boolean) => {
    const types = on ? [...value.types, type] : value.types.filter((t) => t !== type);
    // Drop category filters that no longer match a selected type.
    const kinds = new Set(types);
    const keep = (ids: number[]) =>
      ids.filter((id) => {
        const kind = byCategoryId.get(id)?.kind;
        return kind !== undefined && kinds.has(kind);
      });
    onChange({
      ...value,
      types,
      categories: {
        ...value.categories,
        include: keep(value.categories.include),
        exclude: keep(value.categories.exclude),
      },
    });
  };

  return (
    <div className="space-y-5">
      <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="mb-2 text-sm font-medium">Timeframe &amp; layout</legend>
        <label className={caption}>
          Timeframe
          <select
            className={compact}
            value={value.timeframe.preset}
            onChange={(e) => {
              const preset = e.target.value as TimeframePreset;
              set("timeframe", {
                ...value.timeframe,
                preset,
                days:
                  preset === "last_n_days" ? (value.timeframe.days ?? 30) : value.timeframe.days,
              });
            }}
          >
            {TIMEFRAME_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {value.timeframe.preset === "last_n_days" && (
          <label className={caption}>
            Number of days
            <input
              type="number"
              min={1}
              max={3650}
              className={compact}
              value={value.timeframe.days ?? ""}
              onChange={(e) =>
                set("timeframe", {
                  ...value.timeframe,
                  days: e.target.value ? Number(e.target.value) : undefined,
                })
              }
            />
          </label>
        )}
        {value.timeframe.preset === "custom" && (
          <>
            <label className={caption}>
              From
              <input
                type="date"
                className={compact}
                value={value.timeframe.from ?? ""}
                onChange={(e) =>
                  set("timeframe", { ...value.timeframe, from: e.target.value || undefined })
                }
              />
            </label>
            <label className={caption}>
              To
              <input
                type="date"
                className={compact}
                value={value.timeframe.to ?? ""}
                onChange={(e) =>
                  set("timeframe", { ...value.timeframe, to: e.target.value || undefined })
                }
              />
            </label>
          </>
        )}
        <label className={caption}>
          Compare with
          <select
            className={compact}
            value={value.compareTo}
            disabled={value.timeframe.preset === "all"}
            onChange={(e) => set("compareTo", e.target.value as CompareTo)}
          >
            {COMPARE_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={caption}>
          Group by
          <select
            className={compact}
            value={primary}
            onChange={(e) => {
              const next = e.target.value as Dimension;
              set("groupBy", secondary && secondary !== next ? [next, secondary] : [next]);
            }}
          >
            {DIMENSIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label className={caption}>
          Then by
          <select
            className={compact}
            value={secondary ?? ""}
            onChange={(e) =>
              set("groupBy", e.target.value ? [primary, e.target.value as Dimension] : [primary])
            }
          >
            <option value="">Nothing</option>
            {DIMENSIONS.filter((d) => d.id !== primary).map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label className={caption}>
          Chart
          <select
            className={compact}
            value={value.chart}
            onChange={(e) => set("chart", e.target.value as ChartType)}
          >
            {CHART_TYPES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className={caption}>
          Show top
          <input
            type="number"
            min={1}
            max={100}
            placeholder="All groups"
            className={compact}
            disabled={isTimeDimension(primary)}
            value={value.topN ?? ""}
            onChange={(e) => set("topN", e.target.value ? Number(e.target.value) : null)}
          />
        </label>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="mb-2 text-sm font-medium">Filters</legend>
        <div className={caption} role="group" aria-label="Transaction types">
          Types
          <div className="flex h-9 flex-wrap items-center gap-3">
            {TRANSACTION_TYPES.map((type) => (
              <label key={type} className="text-foreground flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={value.types.includes(type)}
                  onChange={(e) => toggleType(type, e.target.checked)}
                />
                {TYPE_LABELS[type]}
              </label>
            ))}
          </div>
        </div>
        <MultiSelect
          label="Accounts"
          placeholder="All accounts"
          options={accountOptions}
          value={value.accounts}
          onChange={(ids) => set("accounts", ids)}
        />
        <div className="space-y-1">
          <MultiSelect
            label="Only categories"
            placeholder="All categories"
            options={categoryOptions}
            value={value.categories.include}
            onChange={(ids) => set("categories", { ...value.categories, include: ids })}
          />
          {value.categories.include.length > 0 && (
            <label className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={value.categories.includeChildren}
                onChange={(e) =>
                  set("categories", { ...value.categories, includeChildren: e.target.checked })
                }
              />
              Include sub-categories
            </label>
          )}
        </div>
        <MultiSelect
          label="Exclude categories"
          placeholder="None"
          options={categoryOptions}
          value={value.categories.exclude}
          onChange={(ids) => set("categories", { ...value.categories, exclude: ids })}
        />
        <div className={cn(caption, "sm:col-span-2")}>
          <span className="flex items-center justify-between gap-2">
            Tags
            <select
              aria-label="Tag match mode"
              className="bg-background rounded-md border px-1.5 py-0.5 text-xs"
              value={value.tags.mode}
              onChange={(e) =>
                set("tags", {
                  ...value.tags,
                  mode: e.target.value as ReportDefinition["tags"]["mode"],
                })
              }
            >
              <option value="any">Any of</option>
              <option value="all">All of</option>
              <option value="none">None of</option>
            </select>
          </span>
          <TagPicker
            tags={tags}
            allowCreate={false}
            placeholder="Any tags"
            value={tagNames(value.tags.ids)}
            onChange={(names) => set("tags", { ...value.tags, ids: tagIds(names) })}
          />
        </div>
        <div className={cn(caption, "sm:col-span-2")}>
          Exclude tags
          <TagPicker
            tags={tags}
            allowCreate={false}
            placeholder="None"
            value={tagNames(value.tags.exclude)}
            onChange={(names) => set("tags", { ...value.tags, exclude: tagIds(names) })}
          />
        </div>
      </fieldset>

      {mixesIncomeAndExpense && (
        <p className="text-muted-foreground text-xs">
          Income and expenses are added together. Group by <strong>Type</strong> to see them
          separately.
        </p>
      )}
      {errors.map((message) => (
        <p key={message} className="text-destructive text-sm" role="alert">
          {message}
        </p>
      ))}
    </div>
  );
}
