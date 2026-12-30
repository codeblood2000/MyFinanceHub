import { z } from "zod";
import { NotFoundError, withConstraintErrors } from "../errors";
import { NOW_SQL, fromBool, toBool } from "../sql";
import type { SqlClient } from "../types";
import { parseInput } from "../validation";

export const ACCOUNT_TYPES = [
  "bank",
  "cash",
  "credit_card",
  "wallet",
  "investment",
  "loan",
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  currency: string;
  openingBalance: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  /** Opening balance plus all transactions, in minor units. */
  balance: number;
}

export const accountInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  type: z.enum(ACCOUNT_TYPES),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code")
    .default("INR"),
  openingBalance: z.number().int().refine(Number.isSafeInteger).default(0),
});
export type AccountInput = z.input<typeof accountInputSchema>;
export type AccountUpdate = Partial<AccountInput>;

interface AccountRow {
  id: number;
  name: string;
  type: AccountType;
  currency: string;
  opening_balance: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
  balance: number;
}

// Income adds; expenses and outgoing transfers subtract; incoming transfers add.
const SELECT_SQL = `
  SELECT a.id, a.name, a.type, a.currency, a.opening_balance, a.is_archived, a.created_at, a.updated_at,
    a.opening_balance
      + COALESCE((SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END)
                  FROM transactions t WHERE t.account_id = a.id), 0)
      + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.to_account_id = a.id), 0)
      AS balance
  FROM accounts a`;

const mapRow = (row: AccountRow): Account => ({
  id: row.id,
  name: row.name,
  type: row.type,
  currency: row.currency,
  openingBalance: row.opening_balance,
  isArchived: toBool(row.is_archived),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  balance: row.balance,
});

const duplicateName = (name: string) => `An account named "${name}" already exists`;

export async function listAccounts(
  db: SqlClient,
  options: { includeArchived?: boolean } = {},
): Promise<Account[]> {
  const rows = await db.select<AccountRow[]>(
    `${SELECT_SQL} ${options.includeArchived ? "" : "WHERE a.is_archived = 0"}
     ORDER BY a.is_archived, a.name`,
  );
  return rows.map(mapRow);
}

export async function getAccount(db: SqlClient, id: number): Promise<Account> {
  const [row] = await db.select<AccountRow[]>(`${SELECT_SQL} WHERE a.id = $1`, [id]);
  if (!row) throw new NotFoundError("Account", id);
  return mapRow(row);
}

export async function createAccount(db: SqlClient, input: AccountInput): Promise<Account> {
  const data = parseInput(accountInputSchema, input);
  const result = await withConstraintErrors(
    () =>
      db.execute(
        "INSERT INTO accounts (name, type, currency, opening_balance) VALUES ($1, $2, $3, $4)",
        [data.name, data.type, data.currency, data.openingBalance],
      ),
    { unique: duplicateName(data.name) },
  );
  return getAccount(db, result.lastInsertId!);
}

export async function updateAccount(
  db: SqlClient,
  id: number,
  update: AccountUpdate,
): Promise<Account> {
  const current = await getAccount(db, id);
  const data = parseInput(accountInputSchema, { ...current, ...update });
  await withConstraintErrors(
    () =>
      db.execute(
        `UPDATE accounts SET name = $1, type = $2, currency = $3, opening_balance = $4,
         updated_at = ${NOW_SQL} WHERE id = $5`,
        [data.name, data.type, data.currency, data.openingBalance, id],
      ),
    { unique: duplicateName(data.name) },
  );
  return getAccount(db, id);
}

export async function setAccountArchived(
  db: SqlClient,
  id: number,
  archived: boolean,
): Promise<void> {
  const result = await db.execute(
    `UPDATE accounts SET is_archived = $1, updated_at = ${NOW_SQL} WHERE id = $2`,
    [fromBool(archived), id],
  );
  if (result.rowsAffected === 0) throw new NotFoundError("Account", id);
}

/** Deletes an account. Accounts with transactions cannot be deleted; archive them instead. */
export async function deleteAccount(db: SqlClient, id: number): Promise<void> {
  const result = await withConstraintErrors(
    () => db.execute("DELETE FROM accounts WHERE id = $1", [id]),
    { foreignKey: "This account has transactions. Archive it instead of deleting." },
  );
  if (result.rowsAffected === 0) throw new NotFoundError("Account", id);
}
