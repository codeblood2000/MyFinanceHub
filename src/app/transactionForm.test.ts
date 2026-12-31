import { describe, expect, it } from "vitest";
import type { Account } from "@/db/repositories/accounts";
import type { Category } from "@/db/repositories/categories";
import type { Transaction } from "@/db/repositories/transactions";
import {
  applyInlineEdit,
  toTransactionInput,
  todayIso,
  type TransactionForm,
} from "./transactionForm";

const account = (id: number, currency = "INR"): Account => ({
  id,
  name: `A${id}`,
  type: "bank",
  currency,
  openingBalance: 0,
  isArchived: false,
  createdAt: "",
  updatedAt: "",
  balance: 0,
});

const category = (id: number, name: string, parentId: number | null = null): Category => ({
  id,
  name,
  kind: "expense",
  parentId,
  icon: null,
  color: null,
  sortOrder: 0,
  isArchived: false,
  createdAt: "",
  updatedAt: "",
});

const accounts = [account(1), account(2), account(3, "USD"), account(4, "JPY")];
const categories = [category(10, "Food"), category(11, "Groceries", 10)];

const form = (overrides: Partial<TransactionForm> = {}): TransactionForm => ({
  type: "expense",
  date: "2026-12-30",
  amount: "1,234.50",
  accountId: 1,
  toAccountId: null,
  categoryText: "",
  payee: "",
  note: "",
  tagNames: [],
  ...overrides,
});

describe("toTransactionInput", () => {
  it("parses the amount in the account's currency and matches sub-category labels", () => {
    expect(
      toTransactionInput(form({ categoryText: " food › GROCERIES " }), accounts, categories),
    ).toMatchObject({ amount: 123_450, categoryId: 11, toAccountId: null });
    expect(() =>
      toTransactionInput(form({ accountId: 4, amount: "1.5" }), accounts, categories),
    ).toThrow(/decimal/);
  });

  it("rejects missing, zero and negative amounts and unknown categories", () => {
    for (const amount of ["", "0", "-5"]) {
      expect(() => toTransactionInput(form({ amount }), accounts, categories)).toThrow();
    }
    expect(() =>
      toTransactionInput(form({ categoryText: "Groceries" }), accounts, categories),
    ).toThrow(/from the list/);
    expect(() =>
      toTransactionInput(form({ type: "income", categoryText: "Food" }), accounts, categories),
    ).toThrow(/income category/);
  });

  it("builds transfers without category or payee and validates the destination", () => {
    const transfer = form({ type: "transfer", categoryText: "Food", payee: "x" });
    expect(toTransactionInput({ ...transfer, toAccountId: 2 }, accounts, categories)).toMatchObject(
      { toAccountId: 2, categoryId: null, payee: null },
    );
    expect(() => toTransactionInput(transfer, accounts, categories)).toThrow(/transfer to/);
    expect(() => toTransactionInput({ ...transfer, toAccountId: 1 }, accounts, categories)).toThrow(
      /same account/,
    );
    expect(() => toTransactionInput({ ...transfer, toAccountId: 3 }, accounts, categories)).toThrow(
      /currencies/,
    );
  });
});

describe("applyInlineEdit", () => {
  const txn: Transaction = {
    id: 5,
    date: "2026-12-01",
    type: "expense",
    amount: 1_000,
    accountId: 4,
    toAccountId: null,
    categoryId: 11,
    payee: "Shop",
    note: null,
    tagIds: [3],
    createdAt: "",
    updatedAt: "",
  };

  it("changes only the edited field and keeps tags", () => {
    expect(applyInlineEdit(txn, "payee", "Market", accounts)).toEqual({
      date: "2026-12-01",
      type: "expense",
      amount: 1_000,
      accountId: 4,
      toAccountId: null,
      categoryId: 11,
      payee: "Market",
      note: null,
      tagIds: [3],
    });
    expect(applyInlineEdit(txn, "category", "", accounts).categoryId).toBeNull();
  });

  it("parses amounts in the account's currency and rejects non-positive values", () => {
    expect(applyInlineEdit(txn, "amount", "1,500", accounts).amount).toBe(1_500);
    expect(() => applyInlineEdit(txn, "amount", "1.5", accounts)).toThrow(/decimal/);
    expect(() => applyInlineEdit(txn, "amount", "0", accounts)).toThrow(/greater than zero/);
  });
});

describe("todayIso", () => {
  it("uses the local calendar date", () => {
    expect(todayIso(new Date(2026, 0, 2, 23, 30))).toBe("2026-01-02");
  });
});
