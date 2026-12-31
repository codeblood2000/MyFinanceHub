import { describe, expect, it } from "vitest";
import type { Account } from "@/db/repositories/accounts";
import type { Tag } from "@/db/repositories/tags";
import {
  EMPTY_FILTERS,
  countActiveFilters,
  periodRange,
  toRepositoryFilter,
} from "./transactionFilters";

const tag = (id: number, name: string): Tag => ({
  id,
  name,
  color: null,
  createdAt: "",
  usageCount: 0,
});
const jpy: Account = {
  id: 7,
  name: "Yen",
  type: "cash",
  currency: "JPY",
  openingBalance: 0,
  isArchived: false,
  createdAt: "",
  updatedAt: "",
  balance: 0,
};
const ctx = { today: "2026-03-15", accounts: [jpy], tags: [tag(1, "Goa"), tag(2, "office")] };

describe("periodRange", () => {
  it.each([
    ["this-month", "2026-03-01", "2026-03-31"],
    ["last-month", "2026-02-01", "2026-02-28"],
    ["last-30-days", "2026-02-14", "2026-03-15"],
    ["this-year", "2026-01-01", "2026-12-31"],
    ["last-year", "2025-01-01", "2025-12-31"],
  ] as const)("%s", (period, from, to) => {
    expect(periodRange(period, "2026-03-15")).toEqual({ from, to });
  });

  it("crosses year boundaries", () => {
    expect(periodRange("last-month", "2026-01-10")).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });
});

describe("toRepositoryFilter", () => {
  it("returns an unlimited, otherwise empty filter by default", () => {
    expect(toRepositoryFilter(EMPTY_FILTERS, ctx)).toEqual({ filter: { limit: null }, errors: [] });
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
  });

  it("maps every field", () => {
    const state = {
      ...EMPTY_FILTERS,
      search: " swiggy ",
      period: "this-month" as const,
      type: "expense" as const,
      category: "none",
      tagNames: ["goa", "unknown", "Office"],
      tagMode: "all" as const,
      minAmount: "1,000",
      maxAmount: "2000.5",
    };
    expect(toRepositoryFilter(state, ctx)).toEqual({
      filter: {
        limit: null,
        search: "swiggy",
        from: "2026-03-01",
        to: "2026-03-31",
        type: "expense",
        uncategorised: true,
        tagIds: [1, 2],
        tagMode: "all",
        minAmount: 100_000,
        maxAmount: 200_050,
      },
      errors: [],
    });
    expect(countActiveFilters(state)).toBe(6);
  });

  it("uses the custom range and the selected account's currency, reporting bad amounts", () => {
    const { filter, errors } = toRepositoryFilter(
      {
        ...EMPTY_FILTERS,
        period: "custom",
        from: "2026-01-05",
        accountId: 7,
        category: "12",
        minAmount: "1.5",
        maxAmount: "-3",
      },
      ctx,
    );
    expect(filter).toEqual({ limit: null, from: "2026-01-05", accountId: 7, categoryId: 12 });
    expect(errors).toHaveLength(2);
  });
});
