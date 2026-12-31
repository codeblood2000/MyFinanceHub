import { describe, expect, it } from "vitest";
import type { Tag } from "@/db/repositories/tags";
import { reportDefinitionSchema, type ReportDefinitionInput } from "@/reports/definition";
import { OTHER_KEY } from "@/reports/query";
import { drillDownFilters } from "./drillDown";

const tags = [
  { id: 1, name: "goa" },
  { id: 2, name: "office" },
] as Tag[];
const range = { from: "2026-01-01", to: "2026-12-31" };
const drill = (input: ReportDefinitionInput, keys: (string | null)[], labels: string[] = []) =>
  drillDownFilters(reportDefinitionSchema.parse(input), range, keys, labels, tags);

describe("drillDownFilters", () => {
  it("narrows the date range to the clicked bucket and keeps the report type", () => {
    const { filters, approximate } = drill({ groupBy: ["month", "category"] }, ["2026-03", "7"]);
    expect(filters).toMatchObject({
      period: "custom",
      from: "2026-03-01",
      to: "2026-03-31",
      type: "expense",
      category: "7",
    });
    expect(approximate).toBe(false);
  });

  it("maps type, account, tag and payee groups", () => {
    expect(
      drill({ groupBy: ["type"], types: ["income", "expense"] }, ["income"]).filters.type,
    ).toBe("income");
    expect(drill({ groupBy: ["account"] }, ["3"]).filters.accountId).toBe(3);
    expect(drill({ groupBy: ["tag"] }, ["2"], ["office"]).filters).toMatchObject({
      tagNames: ["office"],
      tagMode: "any",
    });
    expect(drill({ groupBy: ["payee"] }, ["dmart"], ["DMart"]).filters.search).toBe("DMart");
  });

  it("maps uncategorised and transfer groups", () => {
    expect(drill({ groupBy: ["category"] }, [null]).filters.category).toBe("none");
    expect(
      drill({ groupBy: ["category"], types: ["expense", "transfer"] }, ["transfer"]).filters,
    ).toMatchObject({ type: "transfer", category: "" });
  });

  it("carries over single-value report filters", () => {
    const { filters, approximate } = drill(
      {
        groupBy: ["month"],
        accounts: [4],
        categories: { include: [9] },
        tags: { ids: [1], mode: "all" },
      },
      ["2026-02"],
    );
    expect(filters).toMatchObject({
      accountId: 4,
      category: "9",
      tagNames: ["goa"],
      tagMode: "all",
    });
    expect(approximate).toBe(false);
  });

  it("flags filters the Transactions page can't express", () => {
    const flagged = (input: ReportDefinitionInput, keys: (string | null)[] = ["2026-01"]) =>
      drill({ groupBy: ["month"], ...input }, keys).approximate;
    expect(flagged({ accounts: [1, 2] })).toBe(true);
    expect(flagged({ categories: { exclude: [3] } })).toBe(true);
    expect(flagged({ types: ["income", "expense"] })).toBe(true);
    expect(flagged({ groupBy: ["category"] }, [OTHER_KEY])).toBe(true);
    expect(flagged({ groupBy: ["tag"] }, [null])).toBe(true);
  });
});
