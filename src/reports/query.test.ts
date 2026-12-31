import { beforeEach, describe, expect, it } from "vitest";
import { createAccount, type Account } from "@/db/repositories/accounts";
import { createCategory, type Category } from "@/db/repositories/categories";
import { getOrCreateTags, type Tag } from "@/db/repositories/tags";
import { createTransaction, type TransactionInput } from "@/db/repositories/transactions";
import type { SqlClient } from "@/db/types";
import { createTestDb } from "@/test/testDb";
import { reportDefinitionSchema, type ReportDefinitionInput } from "./definition";
import { chartData, reportCsv, tableRows } from "./present";
import { OTHER_KEY, runReport } from "./query";
import { bucketKey } from "./timeframe";

let db: SqlClient;
let bank: Account;
let cash: Account;
let usd: Account;
let food: Category;
let groceries: Category;
let rent: Category;
let salary: Category;
let goa: Tag;
let office: Tag;

const MARCH_APRIL = { preset: "custom", from: "2026-03-01", to: "2026-04-30" } as const;

beforeEach(async () => {
  db = createTestDb();
  bank = await createAccount(db, { name: "R Bank", type: "bank" });
  cash = await createAccount(db, { name: "R Cash", type: "cash" });
  usd = await createAccount(db, { name: "R Dollars", type: "bank", currency: "USD" });
  food = await createCategory(db, { name: "R Food", kind: "expense" });
  groceries = await createCategory(db, { name: "R Groceries", kind: "expense", parentId: food.id });
  rent = await createCategory(db, { name: "R Rent", kind: "expense" });
  salary = await createCategory(db, { name: "R Salary", kind: "income" });
  [goa, office] = await getOrCreateTags(db, ["goa", "office"]);

  const add = (t: Partial<TransactionInput>) =>
    createTransaction(db, {
      date: "2026-03-01",
      type: "expense",
      amount: 100,
      accountId: bank.id,
      ...t,
    });
  await add({
    date: "2026-03-05",
    amount: 1000,
    categoryId: groceries.id,
    payee: "DMart",
    tagIds: [goa.id],
  });
  await add({
    date: "2026-03-20",
    amount: 500,
    accountId: cash.id,
    categoryId: food.id,
    payee: "dmart ",
    tagIds: [goa.id, office.id],
  });
  await add({ date: "2026-04-02", amount: 300, categoryId: rent.id });
  await add({ date: "2026-04-10", amount: 200 });
  await add({ date: "2026-04-15", type: "income", amount: 5000, categoryId: salary.id });
  await add({ date: "2026-04-16", type: "transfer", amount: 700, toAccountId: cash.id });
  await add({ date: "2026-02-10", amount: 400, categoryId: groceries.id });
  await add({ date: "2026-04-20", amount: 900, accountId: usd.id, categoryId: groceries.id });
});

const ctx = { today: "2026-04-25", fyStartMonth: 4 };
const run = (input: ReportDefinitionInput) =>
  runReport(db, reportDefinitionSchema.parse({ timeframe: MARCH_APRIL, ...input }), ctx);
const summary = (rows: { labels: string[]; currency: string; amount: number }[]) =>
  rows.map((r) => [...r.labels, r.currency, r.amount].join(" | "));

describe("runReport grouping", () => {
  it("rolls sub-categories into their parent and keeps currencies apart", async () => {
    const result = await run({ groupBy: ["category"] });
    expect(summary(result.rows)).toEqual([
      "R Food | INR | 1500",
      "R Food | USD | 900",
      "R Rent | INR | 300",
      "Uncategorised | INR | 200",
    ]);
    expect(result.rows[0].keys).toEqual([String(food.id)]);
    expect(result.rows[result.rows.length - 1].keys).toEqual([null]);
    expect(result.currencies).toEqual(["INR", "USD"]);
  });

  it("labels sub-categories with their parent", async () => {
    const result = await run({ groupBy: ["subcategory"], accounts: [bank.id] });
    expect(summary(result.rows)).toEqual([
      "R Food › R Groceries | INR | 1000",
      "R Rent | INR | 300",
      "Uncategorised | INR | 200",
    ]);
  });

  it("counts a transaction under each of its tags", async () => {
    const result = await run({ groupBy: ["tag"], accounts: [bank.id, cash.id] });
    expect(summary(result.rows)).toEqual([
      "goa | INR | 1500",
      "No tag | INR | 500",
      "office | INR | 500",
    ]);
    expect(result.rows.map((r) => r.count)).toEqual([2, 2, 1]);
  });

  it("groups payees case-insensitively and by type", async () => {
    const payees = await run({ groupBy: ["payee"], accounts: [bank.id, cash.id] });
    expect(summary(payees.rows)).toEqual(["DMart | INR | 1500", "No payee | INR | 500"]);

    const types = await run({ groupBy: ["type"], types: ["income", "expense", "transfer"] });
    expect(summary(types.rows)).toEqual([
      "Income | INR | 5000",
      "Expenses | INR | 2000",
      "Expenses | USD | 900",
      "Transfers | INR | 700",
    ]);
  });

  it("orders time buckets and lists every bucket in the range", async () => {
    const result = await run({
      timeframe: { preset: "custom", from: "2026-01-01", to: "2026-04-30" },
      groupBy: ["month"],
      accounts: [bank.id],
    });
    expect(summary(result.rows)).toEqual([
      "Feb 2026 | INR | 400",
      "Mar 2026 | INR | 1000",
      "Apr 2026 | INR | 500",
    ]);
    expect(result.buckets).toEqual([["2026-01", "2026-02", "2026-03", "2026-04"]]);
  });

  it("derives buckets from the data for all-time reports", async () => {
    const result = await run({ timeframe: { preset: "all" }, groupBy: ["quarter"] });
    expect(result.range).toBeNull();
    expect(result.buckets).toEqual([["2026-Q1", "2026-Q2"]]);
  });

  it("computes week keys in SQL the same way as in JavaScript", async () => {
    const result = await run({ groupBy: ["week"], accounts: [bank.id] });
    expect(result.rows.map((r) => r.keys[0])).toEqual(
      ["2026-03-05", "2026-04-02", "2026-04-10"].map((d) => bucketKey("week", d)),
    );
  });

  it("folds smaller groups into Other with topN", async () => {
    const result = await run({ groupBy: ["category"], topN: 1 });
    expect(summary(result.rows)).toEqual([
      "R Food | INR | 1500",
      "R Food | USD | 900",
      "Other | INR | 500",
    ]);
    expect(result.rows[result.rows.length - 1].keys).toEqual([OTHER_KEY]);
  });
});

describe("runReport filters", () => {
  const total = async (input: ReportDefinitionInput) =>
    (await run({ groupBy: ["type"], ...input })).rows
      .filter((r) => r.currency === "INR")
      .reduce((sum, r) => sum + r.amount, 0);

  it("filters categories with or without sub-categories", async () => {
    expect(await total({ categories: { include: [food.id] } })).toBe(1500);
    expect(await total({ categories: { include: [food.id], includeChildren: false } })).toBe(500);
    expect(await total({ categories: { exclude: [food.id] } })).toBe(500);
  });

  it("filters tags by any, all, none and exclusions", async () => {
    const ids = [goa.id, office.id];
    expect(await total({ tags: { mode: "any", ids } })).toBe(1500);
    expect(await total({ tags: { mode: "all", ids } })).toBe(500);
    expect(await total({ tags: { mode: "none", ids } })).toBe(500);
    expect(await total({ tags: { exclude: [office.id] } })).toBe(1500);
  });

  it("matches accounts on either side of a transfer", async () => {
    expect(await total({ types: ["transfer"], accounts: [cash.id] })).toBe(700);
    expect(await total({ types: ["transfer"], accounts: [usd.id] })).toBe(0);
  });
});

describe("comparison and presentation", () => {
  it("joins the comparison period by key and by bucket position", async () => {
    const result = await run({
      timeframe: { preset: "custom", from: "2026-03-01", to: "2026-03-31" },
      compareTo: "previous_period",
      groupBy: ["subcategory"],
    });
    expect(result.compare?.range).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(tableRows(result, "INR").map((r) => [r.labels[0], r.amount, r.previous])).toEqual([
      ["R Food › R Groceries", 1000, 400],
      ["R Food", 500, 0],
    ]);

    const monthly = await run({
      timeframe: { preset: "custom", from: "2026-03-01", to: "2026-04-30" },
      compareTo: "previous_period",
      groupBy: ["month"],
      accounts: [bank.id],
    });
    expect(tableRows(monthly, "INR").map((r) => [r.labels[0], r.amount, r.previous])).toEqual([
      ["Mar 2026", 1000, 0],
      ["Apr 2026", 500, 400],
    ]);
    expect(chartData(monthly, "INR").points.map((p) => [p.label, p.values])).toEqual([
      ["Mar 2026", { current: 1000, previous: 0 }],
      ["Apr 2026", { current: 500, previous: 400 }],
    ]);
  });

  it("pivots two groupings into chart series", async () => {
    const result = await run({ groupBy: ["month", "type"], types: ["income", "expense"] });
    const data = chartData(result, "INR");
    expect(data.series.map((s) => s.label)).toEqual(["Income", "Expenses"]);
    expect(data.points.map((p) => [p.label, p.values])).toEqual([
      ["Mar 2026", { income: 0, expense: 1500 }],
      ["Apr 2026", { income: 5000, expense: 500 }],
    ]);
  });

  it("exports CSV with decimals and escaped labels", async () => {
    await createTransaction(db, {
      date: "2026-03-02",
      type: "expense",
      amount: 1234,
      accountId: bank.id,
      payee: 'Cafe "Coffee", Day',
    });
    const result = await run({ groupBy: ["payee"], accounts: [bank.id] });
    expect(reportCsv(result).split("\r\n")).toEqual([
      "Payee,Currency,Amount,Transactions",
      '"Cafe ""Coffee"", Day",INR,12.34,1',
      "DMart,INR,10.00,1",
      "No payee,INR,5.00,2",
      "",
    ]);
  });
});
