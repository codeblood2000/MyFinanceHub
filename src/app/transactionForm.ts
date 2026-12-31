import { ValidationError } from "@/db/errors";
import type { Account } from "@/db/repositories/accounts";
import type { Category } from "@/db/repositories/categories";
import type {
  Transaction,
  TransactionInput,
  TransactionType,
} from "@/db/repositories/transactions";
import { parseMoney } from "@/lib/money";

export interface TransactionForm {
  type: TransactionType;
  date: string;
  amount: string;
  accountId: number | null;
  toAccountId: number | null;
  /** Text typed into the category combobox; matched against `categoryLabel`. */
  categoryText: string;
  payee: string;
  note: string;
  tagNames: string[];
}

export type InlineField = "date" | "payee" | "note" | "amount" | "category";

/**
 * Applies a single inline-edited cell to an existing transaction, producing the full input
 * for `updateTransaction`. `value` is the raw text (or category id as a string, "" for none).
 */
export function applyInlineEdit(
  txn: Transaction,
  field: InlineField,
  value: string,
  accounts: Account[],
): TransactionInput {
  const input: TransactionInput = {
    date: txn.date,
    type: txn.type,
    amount: txn.amount,
    accountId: txn.accountId,
    toAccountId: txn.toAccountId,
    categoryId: txn.categoryId,
    payee: txn.payee,
    note: txn.note,
    tagIds: txn.tagIds,
  };
  switch (field) {
    case "amount": {
      const currency = accounts.find((a) => a.id === txn.accountId)?.currency;
      let amount: number;
      try {
        amount = parseMoney(value, currency);
      } catch (err) {
        throw new ValidationError(err instanceof Error ? err.message : String(err));
      }
      if (amount <= 0) throw new ValidationError("Enter an amount greater than zero");
      return { ...input, amount };
    }
    case "category":
      return { ...input, categoryId: value ? Number(value) : null };
    default:
      return { ...input, [field]: value };
  }
}

/** Today's date in the user's local timezone as YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** "Parent › Child" for sub-categories so the combobox can match either name. */
export function categoryLabel(category: Category, byId: Map<number, Category>): string {
  const parent = category.parentId === null ? undefined : byId.get(category.parentId);
  return parent ? `${parent.name} › ${category.name}` : category.name;
}

/**
 * Validates the form against the loaded accounts/categories and converts it to repository
 * input (tags are resolved separately because unknown names are created on save).
 */
export function toTransactionInput(
  form: TransactionForm,
  accounts: Account[],
  categories: Category[],
): Omit<TransactionInput, "tagIds"> {
  const account = accounts.find((a) => a.id === form.accountId);
  if (!account) throw new ValidationError("Choose an account");

  let amount: number;
  try {
    amount = parseMoney(form.amount, account.currency);
  } catch (err) {
    throw new ValidationError(err instanceof Error ? err.message : String(err));
  }
  if (amount <= 0) throw new ValidationError("Enter an amount greater than zero");

  let toAccountId: number | null = null;
  let categoryId: number | null = null;
  if (form.type === "transfer") {
    const target = accounts.find((a) => a.id === form.toAccountId);
    if (!target) throw new ValidationError("Choose the account to transfer to");
    if (target.id === account.id) throw new ValidationError("Cannot transfer to the same account");
    if (target.currency !== account.currency) {
      throw new ValidationError("Transfers between different currencies are not supported yet");
    }
    toAccountId = target.id;
  } else if (form.categoryText.trim()) {
    const byId = new Map(categories.map((c) => [c.id, c]));
    const text = form.categoryText.trim().toLowerCase();
    const match = categories.find(
      (c) => c.kind === form.type && categoryLabel(c, byId).toLowerCase() === text,
    );
    if (!match) {
      const article = form.type === "income" ? "an" : "a";
      throw new ValidationError(`Choose ${article} ${form.type} category from the list`);
    }
    categoryId = match.id;
  }

  return {
    date: form.date,
    type: form.type,
    amount,
    accountId: account.id,
    toAccountId,
    categoryId,
    payee: form.type === "transfer" ? null : form.payee,
    note: form.note,
  };
}
