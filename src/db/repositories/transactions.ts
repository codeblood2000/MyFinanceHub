import { z } from "zod";
import { NotFoundError, ValidationError, isForeignKeyViolation } from "../errors";
import { NOW_SQL, Params } from "../sql";
import type { SqlClient } from "../types";
import { parseInput } from "../validation";
import { getCategory } from "./categories";

export const TRANSACTION_TYPES = ["expense", "income", "transfer"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export interface Transaction {
  id: number;
  date: string;
  type: TransactionType;
  /** Positive amount in minor units; the type determines the direction. */
  amount: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  payee: string | null;
  note: string | null;
  tagIds: number[];
  createdAt: string;
  updatedAt: string;
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
  }, "Invalid date");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const id = z.number().int().positive();

export const transactionInputSchema = z
  .object({
    date: isoDate,
    type: z.enum(TRANSACTION_TYPES),
    amount: z
      .number()
      .int("Amount must be in minor units")
      .positive("Amount must be greater than zero")
      .refine(Number.isSafeInteger, "Amount is too large"),
    accountId: id,
    toAccountId: id.nullish().default(null),
    categoryId: id.nullish().default(null),
    payee: optionalText(200),
    note: optionalText(1000),
    tagIds: z
      .array(id)
      .default([])
      .transform((ids) => [...new Set(ids)]),
  })
  .superRefine((t, ctx) => {
    if (t.type === "transfer") {
      if (t.toAccountId === null) {
        ctx.addIssue({
          code: "custom",
          path: ["toAccountId"],
          message: "Choose a destination account",
        });
      } else if (t.toAccountId === t.accountId) {
        ctx.addIssue({
          code: "custom",
          path: ["toAccountId"],
          message: "Cannot transfer to the same account",
        });
      }
      if (t.categoryId !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["categoryId"],
          message: "Transfers do not have a category",
        });
      }
    } else if (t.toAccountId !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["toAccountId"],
        message: "Only transfers have a destination account",
      });
    }
  });
export type TransactionInput = z.input<typeof transactionInputSchema>;
type ValidTransaction = z.output<typeof transactionInputSchema>;

export interface TransactionFilter {
  from?: string;
  to?: string;
  type?: TransactionType;
  /** Matches transactions from or to this account. */
  accountId?: number;
  /** Matches this category and its sub-categories. */
  categoryId?: number;
  /** Matches transactions having any of these tags. */
  tagIds?: number[];
  /** Case-insensitive match on payee or note. */
  search?: string;
  limit?: number;
  offset?: number;
}

interface TransactionRow {
  id: number;
  date: string;
  type: TransactionType;
  amount: number;
  account_id: number;
  to_account_id: number | null;
  category_id: number | null;
  payee: string | null;
  note: string | null;
  tag_ids: string | null;
  created_at: string;
  updated_at: string;
}

const SELECT_SQL = `SELECT t.id, t.date, t.type, t.amount, t.account_id, t.to_account_id, t.category_id,
    t.payee, t.note, t.created_at, t.updated_at,
    (SELECT GROUP_CONCAT(tt.tag_id) FROM transaction_tags tt WHERE tt.transaction_id = t.id) AS tag_ids
  FROM transactions t`;

const mapRow = (row: TransactionRow): Transaction => ({
  id: row.id,
  date: row.date,
  type: row.type,
  amount: row.amount,
  accountId: row.account_id,
  toAccountId: row.to_account_id,
  categoryId: row.category_id,
  payee: row.payee,
  note: row.note,
  tagIds: row.tag_ids
    ? row.tag_ids
        .split(",")
        .map(Number)
        .sort((a, b) => a - b)
    : [],
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

async function validate(db: SqlClient, input: TransactionInput): Promise<ValidTransaction> {
  const data = parseInput(transactionInputSchema, input);
  if (data.categoryId !== null) {
    const category = await getCategory(db, data.categoryId);
    if (category.kind !== data.type) {
      throw new ValidationError(`An ${data.type} must use an ${data.type} category`);
    }
  }
  if (data.tagIds.length > 0) {
    const params = new Params();
    const [{ count }] = await db.select<{ count: number }[]>(
      `SELECT COUNT(*) AS count FROM tags WHERE id IN (${params.addAll(data.tagIds)})`,
      params.values,
    );
    if (count !== data.tagIds.length) throw new ValidationError("One or more tags no longer exist");
  }
  return data;
}

const toFriendlyError = (err: unknown): unknown =>
  isForeignKeyViolation(err)
    ? new ValidationError("The selected account, category or tag no longer exists")
    : err;

async function replaceTags(db: SqlClient, transactionId: number, tagIds: number[]): Promise<void> {
  await db.execute("DELETE FROM transaction_tags WHERE transaction_id = $1", [transactionId]);
  if (tagIds.length === 0) return;
  const params = new Params();
  const txn = params.add(transactionId);
  const values = tagIds.map((tagId) => `(${txn}, ${params.add(tagId)})`).join(", ");
  await db.execute(
    `INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ${values}`,
    params.values,
  );
}

export async function getTransaction(db: SqlClient, id: number): Promise<Transaction> {
  const [row] = await db.select<TransactionRow[]>(`${SELECT_SQL} WHERE t.id = $1`, [id]);
  if (!row) throw new NotFoundError("Transaction", id);
  return mapRow(row);
}

export async function createTransaction(
  db: SqlClient,
  input: TransactionInput,
): Promise<Transaction> {
  const data = await validate(db, input);
  let newId: number;
  try {
    const result = await db.execute(
      `INSERT INTO transactions (date, type, amount, account_id, to_account_id, category_id, payee, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        data.date,
        data.type,
        data.amount,
        data.accountId,
        data.toAccountId,
        data.categoryId,
        data.payee,
        data.note,
      ],
    );
    newId = result.lastInsertId!;
  } catch (err) {
    throw toFriendlyError(err);
  }
  try {
    await replaceTags(db, newId, data.tagIds);
  } catch (err) {
    // The SQL plugin can't hold a transaction across calls, so undo the insert manually.
    await db.execute("DELETE FROM transactions WHERE id = $1", [newId]);
    throw toFriendlyError(err);
  }
  return getTransaction(db, newId);
}

/** Replaces all fields (including tags) of an existing transaction. */
export async function updateTransaction(
  db: SqlClient,
  id: number,
  input: TransactionInput,
): Promise<Transaction> {
  const previous = await getTransaction(db, id);
  const data = await validate(db, input);
  try {
    await db.execute(
      `UPDATE transactions SET date = $1, type = $2, amount = $3, account_id = $4, to_account_id = $5,
       category_id = $6, payee = $7, note = $8, updated_at = ${NOW_SQL} WHERE id = $9`,
      [
        data.date,
        data.type,
        data.amount,
        data.accountId,
        data.toAccountId,
        data.categoryId,
        data.payee,
        data.note,
        id,
      ],
    );
  } catch (err) {
    throw toFriendlyError(err);
  }
  try {
    await replaceTags(db, id, data.tagIds);
  } catch (err) {
    await replaceTags(db, id, previous.tagIds);
    throw toFriendlyError(err);
  }
  return getTransaction(db, id);
}

export async function deleteTransaction(db: SqlClient, id: number): Promise<void> {
  const result = await db.execute("DELETE FROM transactions WHERE id = $1", [id]);
  if (result.rowsAffected === 0) throw new NotFoundError("Transaction", id);
}

/** Distinct payees, most frequently used first, for autocomplete. */
export async function listPayees(db: SqlClient, limit = 500): Promise<string[]> {
  const rows = await db.select<{ payee: string }[]>(
    `SELECT MAX(payee) AS payee FROM transactions
     WHERE payee IS NOT NULL
     GROUP BY payee COLLATE NOCASE
     ORDER BY COUNT(*) DESC, MAX(date) DESC, payee
     LIMIT $1`,
    [limit],
  );
  return rows.map((row) => row.payee);
}

/** Lists transactions newest first. */
export async function listTransactions(
  db: SqlClient,
  filter: TransactionFilter = {},
): Promise<Transaction[]> {
  const params = new Params();
  const where: string[] = [];
  if (filter.from) where.push(`t.date >= ${params.add(filter.from)}`);
  if (filter.to) where.push(`t.date <= ${params.add(filter.to)}`);
  if (filter.type) where.push(`t.type = ${params.add(filter.type)}`);
  if (filter.accountId !== undefined) {
    const p = params.add(filter.accountId);
    where.push(`(t.account_id = ${p} OR t.to_account_id = ${p})`);
  }
  if (filter.categoryId !== undefined) {
    const p = params.add(filter.categoryId);
    where.push(`t.category_id IN (SELECT id FROM categories WHERE id = ${p} OR parent_id = ${p})`);
  }
  if (filter.tagIds?.length) {
    where.push(
      `EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = t.id
               AND tt.tag_id IN (${params.addAll(filter.tagIds)}))`,
    );
  }
  if (filter.search?.trim()) {
    const p = params.add(`%${filter.search.trim()}%`);
    where.push(`(t.payee LIKE ${p} OR t.note LIKE ${p})`);
  }
  const limit = params.add(filter.limit ?? 100);
  const offset = params.add(filter.offset ?? 0);
  const rows = await db.select<TransactionRow[]>(
    `${SELECT_SQL} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY t.date DESC, t.id DESC LIMIT ${limit} OFFSET ${offset}`,
    params.values,
  );
  return rows.map(mapRow);
}
