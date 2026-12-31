import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/test/testDb";
import { ValidationError } from "../errors";
import type { SqlClient } from "../types";
import { createAccount, type Account } from "./accounts";
import { createCategory, type Category } from "./categories";
import { getOrCreateTags, type Tag } from "./tags";
import {
  addTagsToTransactions,
  createTransaction,
  deleteTransaction,
  deleteTransactions,
  getRunningBalances,
  getTransaction,
  listPayees,
  listTransactions,
  removeTagsFromTransactions,
  setTransactionsCategory,
  updateTransaction,
  type TransactionInput,
} from "./transactions";

let db: SqlClient;
let bank: Account;
let cash: Account;
let food: Category;
let groceries: Category;
let salary: Category;
let goa: Tag;
let office: Tag;

beforeEach(async () => {
  db = createTestDb();
  bank = await createAccount(db, { name: "Test Bank", type: "bank" });
  cash = await createAccount(db, { name: "Test Cash", type: "cash" });
  food = await createCategory(db, { name: "Test Food", kind: "expense" });
  groceries = await createCategory(db, {
    name: "Test Groceries",
    kind: "expense",
    parentId: food.id,
  });
  salary = await createCategory(db, { name: "Test Salary", kind: "income" });
  [goa, office] = await getOrCreateTags(db, ["goa", "office"]);
});

const expense = (overrides: Partial<TransactionInput> = {}): TransactionInput => ({
  date: "2026-12-15",
  type: "expense",
  amount: 1_000,
  accountId: bank.id,
  categoryId: groceries.id,
  ...overrides,
});

describe("transactions repository", () => {
  it("lists distinct payees case-insensitively, most used first", async () => {
    await createTransaction(db, expense({ payee: "Swiggy" }));
    await createTransaction(db, expense({ payee: "swiggy" }));
    await createTransaction(db, expense({ payee: "BigBasket" }));
    await createTransaction(db, expense());
    expect((await listPayees(db)).map((p) => p.toLowerCase())).toEqual(["swiggy", "bigbasket"]);
  });
  it("creates a transaction with tags and trimmed text", async () => {
    const txn = await createTransaction(
      db,
      expense({ payee: "  BigBasket ", note: "", tagIds: [office.id, goa.id, goa.id] }),
    );
    expect(txn).toMatchObject({
      date: "2026-12-15",
      type: "expense",
      amount: 1_000,
      accountId: bank.id,
      toAccountId: null,
      categoryId: groceries.id,
      payee: "BigBasket",
      note: null,
      tagIds: [goa.id, office.id],
    });
  });

  it.each<[string, () => Partial<TransactionInput>, RegExp]>([
    ["income with expense category", () => ({ type: "income" }), /income category/],
    ["zero amount", () => ({ amount: 0 }), /greater than zero/],
    ["fractional amount", () => ({ amount: 10.5 }), /minor units/],
    ["invalid calendar date", () => ({ date: "2026-02-30" }), /Invalid date/],
    ["transfer without destination", () => ({ type: "transfer", categoryId: null }), /destination/],
    [
      "transfer to same account",
      () => ({ type: "transfer", categoryId: null, toAccountId: bank.id }),
      /same account/,
    ],
    [
      "transfer with category",
      () => ({ type: "transfer", toAccountId: cash.id }),
      /do not have a category/,
    ],
    ["expense with destination", () => ({ toAccountId: cash.id }), /Only transfers/],
  ])("rejects %s", async (_, overrides, message) => {
    await expect(createTransaction(db, expense(overrides()))).rejects.toThrow(message);
  });

  it("does not insert anything when a tag does not exist", async () => {
    await expect(createTransaction(db, expense({ tagIds: [999] }))).rejects.toThrow(
      ValidationError,
    );
    expect(await listTransactions(db)).toEqual([]);
  });

  it("creates transfers between accounts", async () => {
    const txn = await createTransaction(db, {
      date: "2026-12-15",
      type: "transfer",
      amount: 500,
      accountId: bank.id,
      toAccountId: cash.id,
    });
    expect(txn).toMatchObject({ type: "transfer", toAccountId: cash.id, categoryId: null });
  });

  it("updates all fields and replaces tags", async () => {
    const { id } = await createTransaction(db, expense({ tagIds: [goa.id] }));
    const updated = await updateTransaction(db, id, {
      date: "2026-12-20",
      type: "income",
      amount: 50_000,
      accountId: cash.id,
      categoryId: salary.id,
      tagIds: [office.id],
    });
    expect(updated).toMatchObject({
      date: "2026-12-20",
      type: "income",
      amount: 50_000,
      accountId: cash.id,
      categoryId: salary.id,
      tagIds: [office.id],
    });
  });

  it("deletes a transaction", async () => {
    const { id } = await createTransaction(db, expense());
    await deleteTransaction(db, id);
    await expect(getTransaction(db, id)).rejects.toThrow(/not found/);
  });

  describe("listTransactions", () => {
    beforeEach(async () => {
      await createTransaction(db, expense({ date: "2026-11-30", payee: "Old" }));
      await createTransaction(
        db,
        expense({ date: "2026-12-01", categoryId: food.id, tagIds: [goa.id] }),
      );
      await createTransaction(
        db,
        expense({ date: "2026-12-01", payee: "BigBasket", tagIds: [office.id] }),
      );
      await createTransaction(db, {
        date: "2026-12-05",
        type: "transfer",
        amount: 500,
        accountId: bank.id,
        toAccountId: cash.id,
        note: "ATM",
      });
      await createTransaction(db, {
        date: "2026-12-10",
        type: "income",
        amount: 9_000,
        accountId: bank.id,
        categoryId: salary.id,
      });
    });

    const dates = async (filter: Parameters<typeof listTransactions>[1]) =>
      (await listTransactions(db, filter)).map((t) => `${t.date}:${t.type}`);

    it("orders newest first, breaking ties by most recently created", async () => {
      const all = await listTransactions(db);
      expect(all.map((t) => t.date)).toEqual([
        "2026-12-10",
        "2026-12-05",
        "2026-12-01",
        "2026-12-01",
        "2026-11-30",
      ]);
      expect(all[2].payee).toBe("BigBasket");
    });

    it("filters by inclusive date range and type", async () => {
      expect(await dates({ from: "2026-12-01", to: "2026-12-05", type: "expense" })).toEqual([
        "2026-12-01:expense",
        "2026-12-01:expense",
      ]);
    });

    it("includes sub-categories when filtering by a parent category", async () => {
      expect(await listTransactions(db, { categoryId: food.id })).toHaveLength(3);
      expect(await listTransactions(db, { categoryId: groceries.id })).toHaveLength(2);
    });

    it("matches incoming transfers when filtering by account", async () => {
      expect(await dates({ accountId: cash.id })).toEqual(["2026-12-05:transfer"]);
    });

    it("filters by any of the given tags", async () => {
      expect(await listTransactions(db, { tagIds: [goa.id, office.id] })).toHaveLength(2);
    });

    it("searches payee and note case-insensitively", async () => {
      expect(await dates({ search: "atm" })).toEqual(["2026-12-05:transfer"]);
      expect(await dates({ search: "bigb" })).toEqual(["2026-12-01:expense"]);
    });

    it("paginates", async () => {
      expect(await dates({ limit: 2, offset: 1 })).toEqual([
        "2026-12-05:transfer",
        "2026-12-01:expense",
      ]);
    });

    it("returns every match when limit is null", async () => {
      for (let i = 0; i < 100; i++) await createTransaction(db, expense());
      expect(await listTransactions(db, { limit: null })).toHaveLength(105);
    });

    it("matches tags in any, all or none mode", async () => {
      const both = await createTransaction(db, expense({ tagIds: [goa.id, office.id] }));
      const tagIds = [goa.id, office.id];
      expect(await listTransactions(db, { tagIds, tagMode: "any" })).toHaveLength(3);
      expect((await listTransactions(db, { tagIds, tagMode: "all" })).map((t) => t.id)).toEqual([
        both.id,
      ]);
      expect(await listTransactions(db, { tagIds, tagMode: "none" })).toHaveLength(3);
    });

    it("filters by amount range, uncategorised and category name search", async () => {
      expect(await dates({ minAmount: 500, maxAmount: 999 })).toEqual(["2026-12-05:transfer"]);
      await createTransaction(db, expense({ categoryId: null, date: "2026-12-20" }));
      expect(await dates({ uncategorised: true })).toEqual(["2026-12-20:expense"]);
      expect(await dates({ search: "salary" })).toEqual(["2026-12-10:income"]);
    });
  });

  it("computes running balances in date order including transfers", async () => {
    const opening = await createAccount(db, {
      name: "Opening",
      type: "bank",
      openingBalance: 10_000,
    });
    const later = await createTransaction(
      db,
      expense({ accountId: opening.id, date: "2026-12-20" }),
    );
    const first = await createTransaction(db, {
      date: "2026-12-01",
      type: "income",
      amount: 5_000,
      accountId: opening.id,
    });
    const incoming = await createTransaction(db, {
      date: "2026-12-10",
      type: "transfer",
      amount: 2_000,
      accountId: cash.id,
      toAccountId: opening.id,
    });
    const balances = await getRunningBalances(db, opening.id);
    expect([...balances]).toEqual([
      [first.id, 15_000],
      [incoming.id, 17_000],
      [later.id, 16_000],
    ]);
    expect((await getRunningBalances(db, cash.id)).get(incoming.id)).toBe(-2_000);
  });

  describe("bulk operations", () => {
    let ids: number[];
    let transferId: number;
    beforeEach(async () => {
      const a = await createTransaction(db, expense({ tagIds: [goa.id] }));
      const b = await createTransaction(db, expense({ categoryId: null }));
      const transfer = await createTransaction(db, {
        date: "2026-12-05",
        type: "transfer",
        amount: 500,
        accountId: bank.id,
        toAccountId: cash.id,
      });
      transferId = transfer.id;
      ids = [a.id, b.id, transfer.id];
    });

    it("sets category only where the type matches and clears categories", async () => {
      expect(await setTransactionsCategory(db, ids, food.id)).toEqual({ updated: 2, skipped: 1 });
      expect((await getTransaction(db, ids[1])).categoryId).toBe(food.id);
      expect(await setTransactionsCategory(db, ids, salary.id)).toEqual({
        updated: 0,
        skipped: 3,
      });
      expect(await setTransactionsCategory(db, ids, null)).toEqual({ updated: 2, skipped: 1 });
      expect((await getTransaction(db, ids[0])).categoryId).toBeNull();
      expect((await getTransaction(db, transferId)).categoryId).toBeNull();
    });

    it("adds and removes tags without duplicating links", async () => {
      await addTagsToTransactions(db, ids, [goa.id, office.id]);
      for (const id of ids) {
        expect((await getTransaction(db, id)).tagIds).toEqual([goa.id, office.id].sort());
      }
      await removeTagsFromTransactions(db, ids, [goa.id]);
      expect((await getTransaction(db, ids[0])).tagIds).toEqual([office.id]);
    });

    it("deletes many transactions", async () => {
      expect(await deleteTransactions(db, [...ids, ids[0]])).toBe(3);
      expect(await listTransactions(db)).toEqual([]);
    });
  });
});
