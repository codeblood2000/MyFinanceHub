import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/test/testDb";
import { ConflictError, ValidationError } from "../errors";
import type { SqlClient } from "../types";
import {
  createAccount,
  deleteAccount,
  getAccount,
  listAccounts,
  setAccountArchived,
  updateAccount,
} from "./accounts";
import { createTransaction } from "./transactions";

let db: SqlClient;
beforeEach(() => {
  db = createTestDb();
});

describe("accounts repository", () => {
  it("creates an account with defaults", async () => {
    const account = await createAccount(db, { name: "  HDFC Savings ", type: "bank" });
    expect(account).toMatchObject({
      name: "HDFC Savings",
      type: "bank",
      currency: "INR",
      openingBalance: 0,
      balance: 0,
      isArchived: false,
    });
  });

  it("rejects duplicate names case-insensitively", async () => {
    await createAccount(db, { name: "Cash", type: "cash" });
    await expect(createAccount(db, { name: "cash", type: "wallet" })).rejects.toThrow(
      ConflictError,
    );
  });

  it("validates input", async () => {
    await expect(createAccount(db, { name: " ", type: "bank" })).rejects.toThrow(ValidationError);
    await expect(createAccount(db, { name: "X", type: "bank", currency: "rupee" })).rejects.toThrow(
      ValidationError,
    );
  });

  it("updates only the provided fields", async () => {
    const { id } = await createAccount(db, {
      name: "Card",
      type: "credit_card",
      openingBalance: -500,
    });
    const updated = await updateAccount(db, id, { name: "Amex" });
    expect(updated).toMatchObject({ name: "Amex", type: "credit_card", openingBalance: -500 });
  });

  it("computes balances from opening balance, income, expenses and transfers", async () => {
    const bank = await createAccount(db, { name: "Bank", type: "bank", openingBalance: 100_000 });
    const cash = await createAccount(db, { name: "Cash", type: "cash" });
    const base = { date: "2026-12-01", accountId: bank.id };
    await createTransaction(db, { ...base, type: "income", amount: 50_000 });
    await createTransaction(db, { ...base, type: "expense", amount: 20_000 });
    await createTransaction(db, {
      ...base,
      type: "transfer",
      amount: 30_000,
      toAccountId: cash.id,
    });

    expect((await getAccount(db, bank.id)).balance).toBe(100_000);
    expect((await getAccount(db, cash.id)).balance).toBe(30_000);
  });

  it("hides archived accounts unless requested", async () => {
    const { id } = await createAccount(db, { name: "Old", type: "wallet" });
    await setAccountArchived(db, id, true);
    expect(await listAccounts(db)).toEqual([]);
    expect(await listAccounts(db, { includeArchived: true })).toHaveLength(1);
  });

  it("refuses to delete an account that has transactions", async () => {
    const { id } = await createAccount(db, { name: "Bank", type: "bank" });
    await createTransaction(db, { date: "2026-12-01", type: "income", amount: 1, accountId: id });
    await expect(deleteAccount(db, id)).rejects.toThrow(ConflictError);
  });
});
