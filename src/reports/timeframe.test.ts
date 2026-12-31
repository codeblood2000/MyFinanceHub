import { describe, expect, it } from "vitest";
import { reportDefinitionSchema, type Timeframe } from "./definition";
import {
  bucketKey,
  bucketLabel,
  bucketRange,
  compareRange,
  enumerateBuckets,
  resolveTimeframe,
} from "./timeframe";

const ctx = { today: "2026-05-15", fyStartMonth: 4 };
const resolve = (tf: Timeframe, today = ctx.today) => resolveTimeframe(tf, { ...ctx, today });

describe("resolveTimeframe", () => {
  it.each([
    ["this_month", "2026-05-01", "2026-05-31"],
    ["last_month", "2026-04-01", "2026-04-30"],
    ["this_quarter", "2026-04-01", "2026-06-30"],
    ["last_quarter", "2026-01-01", "2026-03-31"],
    ["ytd", "2026-01-01", "2026-05-15"],
    ["this_year", "2026-01-01", "2026-12-31"],
    ["last_year", "2025-01-01", "2025-12-31"],
    ["this_fy", "2026-04-01", "2027-03-31"],
    ["last_fy", "2025-04-01", "2026-03-31"],
    ["last_12_months", "2025-06-01", "2026-05-31"],
  ] as const)("%s", (preset, from, to) => {
    expect(resolve({ preset })).toEqual({ from, to });
  });

  it("handles year boundaries and financial years starting before today's month", () => {
    expect(resolve({ preset: "last_month" }, "2026-01-10")).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
    expect(resolve({ preset: "last_quarter" }, "2026-02-10")).toEqual({
      from: "2025-10-01",
      to: "2025-12-31",
    });
    expect(resolve({ preset: "this_fy" }, "2026-02-10")).toEqual({
      from: "2025-04-01",
      to: "2026-03-31",
    });
    expect(
      resolveTimeframe({ preset: "this_fy" }, { today: "2026-02-10", fyStartMonth: 1 }),
    ).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });

  it("supports last N days, custom ranges and all time", () => {
    expect(resolve({ preset: "last_n_days", days: 7 })).toEqual({
      from: "2026-05-09",
      to: "2026-05-15",
    });
    expect(resolve({ preset: "custom", from: "2026-01-05", to: "2026-02-10" })).toEqual({
      from: "2026-01-05",
      to: "2026-02-10",
    });
    expect(resolve({ preset: "all" })).toBeNull();
  });
});

describe("compareRange", () => {
  it("shifts month-aligned ranges by whole months", () => {
    expect(compareRange({ from: "2026-03-01", to: "2026-03-31" }, "previous_period")).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(compareRange({ from: "2026-04-01", to: "2026-06-30" }, "previous_period")).toEqual({
      from: "2026-01-01",
      to: "2026-03-31",
    });
    expect(compareRange({ from: "2024-02-01", to: "2024-02-29" }, "previous_year")).toEqual({
      from: "2023-02-01",
      to: "2023-02-28",
    });
  });

  it("shifts other ranges by their length in days", () => {
    expect(compareRange({ from: "2026-05-09", to: "2026-05-15" }, "previous_period")).toEqual({
      from: "2026-05-02",
      to: "2026-05-08",
    });
    expect(compareRange({ from: "2024-02-29", to: "2024-03-10" }, "previous_year")).toEqual({
      from: "2023-02-28",
      to: "2023-03-10",
    });
  });

  it("returns null without a range or comparison", () => {
    expect(compareRange(null, "previous_period")).toBeNull();
    expect(compareRange({ from: "2026-01-01", to: "2026-01-31" }, "none")).toBeNull();
  });
});

describe("buckets", () => {
  it("computes keys, ranges and labels", () => {
    expect(bucketKey("week", "2026-05-17")).toBe("2026-05-11"); // Sunday → Monday
    expect(bucketKey("week", "2026-05-11")).toBe("2026-05-11");
    expect(bucketKey("quarter", "2026-11-03")).toBe("2026-Q4");
    expect(bucketRange("quarter", "2026-Q1")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(bucketRange("month", "2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(bucketLabel("month", "2026-03")).toBe("Mar 2026");
    expect(bucketLabel("quarter", "2026-Q3")).toBe("Q3 2026");
  });

  it("enumerates every bucket in a range", () => {
    expect(enumerateBuckets("month", { from: "2025-11-15", to: "2026-02-01" })).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    expect(enumerateBuckets("week", { from: "2026-05-01", to: "2026-05-20" })).toEqual([
      "2026-04-27",
      "2026-05-04",
      "2026-05-11",
      "2026-05-18",
    ]);
    expect(enumerateBuckets("day", { from: "2020-01-01", to: "2026-01-01" })).toBeNull();
  });
});

describe("reportDefinitionSchema", () => {
  it("fills defaults and removes duplicate ids", () => {
    const def = reportDefinitionSchema.parse({ accounts: [2, 2, 3] });
    expect(def).toMatchObject({
      timeframe: { preset: "this_month" },
      types: ["expense"],
      categories: { include: [], exclude: [], includeChildren: true },
      tags: { mode: "any", ids: [], exclude: [] },
      accounts: [2, 3],
      groupBy: ["category"],
      chart: "bar",
      compareTo: "none",
      topN: null,
    });
  });

  it("rejects invalid definitions", () => {
    const fails = (input: unknown) => !reportDefinitionSchema.safeParse(input).success;
    expect(fails({ groupBy: ["month", "month"] })).toBe(true);
    expect(fails({ groupBy: ["month", "tag", "type"] })).toBe(true);
    expect(fails({ types: [] })).toBe(true);
    expect(fails({ timeframe: { preset: "custom", from: "2026-02-01", to: "2026-01-01" } })).toBe(
      true,
    );
    expect(fails({ timeframe: { preset: "last_n_days" } })).toBe(true);
  });
});
