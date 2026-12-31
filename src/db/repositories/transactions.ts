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

export type TagMatchMode = "any" | "all" | "none";

export interface TransactionFilter {
  from?: string;
  to?: string;
  type?: TransactionType;
  /** Matches transactions from or to this account. */
  accountId?: number;
  /** Matches this category and its sub-categories. */
  categoryId?: number;
  /** Matches income/expenses without a category (ignored when `categoryId` is set). */
  uncategorised?: boolean;
  tagIds?: number[];
  /** How `tagIds` match: having any of them (default), all of them, or none of them. */
  tagMode?: TagMatchMode;
  /** Inclusive amount range in minor units. */
  minAmount?: number;
  maxAmount?: number;
  /** Case-insensitive match on payee, note or category name. */
  search?: string;
  /** Maximum rows to return (default 100); `null` returns every match. */
  limit?: number | null;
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
  } else if (filter.uncategorised) {
    where.push("(t.category_id IS NULL AND t.type <> 'transfer')");
  }
  if (filter.tagIds?.length) {
    const ids = params.addAll(filter.tagIds);
    const matching = `SELECT COUNT(*) FROM transaction_tags tt
                      WHERE tt.transaction_id = t.id AND tt.tag_id IN (${ids})`;
    const mode = filter.tagMode ?? "any";
    if (mode === "all") {
      where.push(`(${matching}) = ${params.add(new Set(filter.tagIds).size)}`);
    } else {
      where.push(`(${matching}) ${mode === "none" ? "= 0" : "> 0"}`);
    }
  }
  if (filter.minAmount !== undefined) where.push(`t.amount >= ${params.add(filter.minAmount)}`);
  if (filter.maxAmount !== undefined) where.push(`t.amount <= ${params.add(filter.maxAmount)}`);
  if (filter.search?.trim()) {
    const p = params.add(`%${filter.search.trim()}%`);
    where.push(
      `(t.payee LIKE ${p} OR t.note LIKE ${p}
        OR EXISTS (SELECT 1 FROM categories c WHERE c.id = t.category_id AND c.name LIKE ${p}))`,
    );
  }
  // SQLite treats a negative LIMIT as "no limit".
  const limit = params.add(filter.limit === null ? -1 : (filter.limit ?? 100));
  const offset = params.add(filter.offset ?? 0);
  const rows = await db.select<TransactionRow[]>(
    `${SELECT_SQL} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY t.date DESC, t.id DESC LIMIT ${limit} OFFSET ${offset}`,
    params.values,
  );
  return rows.map(mapRow);
}

/**
 * The account's balance immediately after each of its transactions (keyed by transaction id),
 * in date then id order, starting from the opening balance.
 */
export async function getRunningBalances(
  db: SqlClient,
  accountId: number,
): Promise<Map<number, number>> {
  const rows = await db.select<{ id: number; balance: number }[]>(
    `SELECT t.id,
       a.opening_balance + SUM(
         CASE WHEN t.to_account_id = $1 THEN t.amount
              WHEN t.type = 'income' THEN t.amount
              ELSE -t.amount END
       ) OVER (ORDER BY t.date, t.id ROWS UNBOUNDED PRECEDING) AS balance
     FROM transactions t JOIN accounts a ON a.id = $1
     WHERE t.account_id = $1 OR t.to_account_id = $1`,
    [accountId],
  );
  return new Map(rows.map((row) => [row.id, row.balance]));
}

// Keeps bulk statements well under SQLite's bound-parameter limit.
const CHUNK_SIZE = 500;

async function inChunks(ids: number[], run: (chunk: number[]) => Promise<number>): Promise<number> {
  let total = 0;
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    total += await run(unique.slice(i, i + CHUNK_SIZE));
  }
  return total;
}

export interface BulkResult {
  /** Transactions changed. */
  updated: number;
  /** Requested transactions left unchanged (e.g. type doesn't match the category). */
  skipped: number;
}

/**
 * Sets (or clears, with `null`) the category of many transactions. Only transactions whose
 * type matches the category's kind are changed; transfers never get a category.
 */
export async function setTransactionsCategory(
  db: SqlClient,
  ids: number[],
  categoryId: number | null,
): Promise<BulkResult> {
  const kind = categoryId === null ? null : (await getCategory(db, categoryId)).kind;
  const updated = await inChunks(ids, async (chunk) => {
    const params = new Params();
    const category = params.add(categoryId);
    const typeMatch = kind === null ? "type <> 'transfer'" : `type = ${params.add(kind)}`;
    const result = await db.execute(
      `UPDATE transactions SET category_id = ${category}, updated_at = ${NOW_SQL}
       WHERE id IN (${params.addAll(chunk)}) AND ${typeMatch}`,
      params.values,
    );
    return result.rowsAffected;
  });
  return { updated, skipped: new Set(ids).size - updated };
}

/** Adds the tags to every given transaction (existing links are kept). */
export async function addTagsToTransactions(
  db: SqlClient,
  ids: number[],
  tagIds: number[],
): Promise<void> {
  if (tagIds.length === 0) return;
  await inChunks(ids, async (chunk) => {
    const params = new Params();
    await db.execute(
      `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
       SELECT t.id, g.id FROM transactions t, tags g
       WHERE t.id IN (${params.addAll(chunk)}) AND g.id IN (${params.addAll(tagIds)})`,
      params.values,
    );
    return 0;
  });
}

/** Removes the tags from every given transaction. */
export async function removeTagsFromTransactions(
  db: SqlClient,
  ids: number[],
  tagIds: number[],
): Promise<void> {
  if (tagIds.length === 0) return;
  await inChunks(ids, async (chunk) => {
    const params = new Params();
    await db.execute(
      `DELETE FROM transaction_tags
       WHERE transaction_id IN (${params.addAll(chunk)}) AND tag_id IN (${params.addAll(tagIds)})`,
      params.values,
    );
    return 0;
  });
}

/** Deletes many transactions and returns how many were removed. */
export async function deleteTransactions(db: SqlClient, ids: number[]): Promise<number> {
  return inChunks(ids, async (chunk) => {
    const params = new Params();
    const result = await db.execute(
      `DELETE FROM transactions WHERE id IN (${params.addAll(chunk)})`,
      params.values,
    );
    return result.rowsAffected;
  });
}
