import { z } from "zod";
import { TRANSACTION_TYPES } from "@/db/repositories/transactions";

export const TIMEFRAME_PRESETS = [
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "this_quarter", label: "This quarter" },
  { id: "last_quarter", label: "Last quarter" },
  { id: "ytd", label: "Year to date" },
  { id: "this_year", label: "This year" },
  { id: "last_year", label: "Last year" },
  { id: "this_fy", label: "This financial year" },
  { id: "last_fy", label: "Last financial year" },
  { id: "last_12_months", label: "Last 12 months" },
  { id: "last_n_days", label: "Last N days" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Custom range" },
] as const;
export type TimeframePreset = (typeof TIMEFRAME_PRESETS)[number]["id"];

export const DIMENSIONS = [
  { id: "category", label: "Category", time: false },
  { id: "subcategory", label: "Sub-category", time: false },
  { id: "tag", label: "Tag", time: false },
  { id: "account", label: "Account", time: false },
  { id: "payee", label: "Payee", time: false },
  { id: "type", label: "Type", time: false },
  { id: "day", label: "Day", time: true },
  { id: "week", label: "Week", time: true },
  { id: "month", label: "Month", time: true },
  { id: "quarter", label: "Quarter", time: true },
  { id: "year", label: "Year", time: true },
] as const;
export type Dimension = (typeof DIMENSIONS)[number]["id"];
export type TimeDimension = Extract<(typeof DIMENSIONS)[number], { time: true }>["id"];

export const isTimeDimension = (dim: Dimension): dim is TimeDimension =>
  DIMENSIONS.some((d) => d.id === dim && d.time);

export const CHART_TYPES = [
  { id: "bar", label: "Bar" },
  { id: "stacked_bar", label: "Stacked bar" },
  { id: "line", label: "Line" },
  { id: "pie", label: "Pie" },
  { id: "donut", label: "Donut" },
  { id: "table", label: "Table only" },
] as const;
export type ChartType = (typeof CHART_TYPES)[number]["id"];

export const COMPARE_OPTIONS = [
  { id: "none", label: "No comparison" },
  { id: "previous_period", label: "Previous period" },
  { id: "previous_year", label: "Same period last year" },
] as const;
export type CompareTo = (typeof COMPARE_OPTIONS)[number]["id"];

const ids = <T extends readonly { id: string }[]>(list: T) =>
  list.map((item) => item.id) as unknown as [T[number]["id"], ...T[number]["id"][]];

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Invalid date");

const idList = z
  .array(z.number().int().positive())
  .default([])
  .transform((list) => [...new Set(list)]);

export const timeframeSchema = z
  .object({
    preset: z.enum(ids(TIMEFRAME_PRESETS)),
    /** Number of days for `last_n_days`. */
    days: z.number().int().min(1).max(3650).optional(),
    /** Inclusive range for `custom`. */
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .superRefine((tf, ctx) => {
    if (tf.preset === "last_n_days" && tf.days === undefined) {
      ctx.addIssue({ code: "custom", path: ["days"], message: "Enter the number of days" });
    }
    if (tf.preset === "custom") {
      if (!tf.from || !tf.to) {
        ctx.addIssue({ code: "custom", path: ["from"], message: "Choose a start and end date" });
      } else if (tf.from > tf.to) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "End date must be on or after start",
        });
      }
    }
  });
export type Timeframe = z.infer<typeof timeframeSchema>;

export const reportDefinitionSchema = z.object({
  version: z.literal(1).default(1),
  timeframe: timeframeSchema.prefault({ preset: "this_month" }),
  types: z
    .array(z.enum(TRANSACTION_TYPES))
    .min(1, "Choose at least one transaction type")
    .default(["expense"])
    .transform((list) => [...new Set(list)]),
  categories: z
    .object({
      include: idList,
      exclude: idList,
      /** Whether including a parent category also includes its sub-categories. */
      includeChildren: z.boolean().default(true),
    })
    .prefault({}),
  tags: z
    .object({
      mode: z.enum(["any", "all", "none"]).default("any"),
      ids: idList,
      exclude: idList,
    })
    .prefault({}),
  accounts: idList,
  groupBy: z
    .array(z.enum(ids(DIMENSIONS)))
    .min(1, "Choose at least one grouping")
    .max(2, "Group by at most two fields")
    .default(["category"])
    .refine((list) => new Set(list).size === list.length, "Group-by fields must differ"),
  chart: z.enum(ids(CHART_TYPES)).default("bar"),
  compareTo: z.enum(ids(COMPARE_OPTIONS)).default("none"),
  /** Keep the largest N groups of the first grouping and combine the rest as "Other". */
  topN: z.number().int().min(1).max(100).nullable().default(null),
});

export type ReportDefinition = z.output<typeof reportDefinitionSchema>;
export type ReportDefinitionInput = z.input<typeof reportDefinitionSchema>;

export const DEFAULT_REPORT: ReportDefinition = reportDefinitionSchema.parse({});

export const labelOf = <T extends readonly { id: string; label: string }[]>(
  list: T,
  id: T[number]["id"],
): string => list.find((item) => item.id === id)?.label ?? id;
