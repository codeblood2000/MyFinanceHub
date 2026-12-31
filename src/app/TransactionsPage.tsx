import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { RowSelectionState, Updater } from "@tanstack/react-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { listAccounts, type Account } from "@/db/repositories/accounts";
import { listCategories, type Category } from "@/db/repositories/categories";
import { getOrCreateTags, listTags, type Tag } from "@/db/repositories/tags";
import {
  addTagsToTransactions,
  deleteTransaction,
  deleteTransactions,
  getRunningBalances,
  listPayees,
  listTransactions,
  removeTagsFromTransactions,
  setTransactionsCategory,
  updateTransaction,
  type Transaction,
} from "@/db/repositories/transactions";
import { formatMoney } from "@/lib/money";
import { BulkActions } from "./BulkActions";
import { ErrorAlert } from "./components";
import type { DrillDownState } from "./reports/ReportView";
import { errorMessage } from "./formStyles";
import { TransactionEntryForm } from "./TransactionEntryForm";
import { TransactionFilterBar } from "./TransactionFilterBar";
import { applyInlineEdit, categoryLabel, todayIso, type InlineField } from "./transactionForm";
import { EMPTY_FILTERS, toRepositoryFilter, type FilterState } from "./transactionFilters";
import { TransactionTable, type TransactionRowView } from "./TransactionTable";

interface Lookups {
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  payees: string[];
}

const EMPTY_LOOKUPS: Lookups = { accounts: [], categories: [], tags: [], payees: [] };

async function fetchLookups(): Promise<Lookups> {
  const db = await getDb();
  const [accounts, categories, tags, payees] = await Promise.all([
    listAccounts(db, { includeArchived: true }),
    listCategories(db, { includeArchived: true }),
    listTags(db),
    listPayees(db),
  ]);
  return { accounts, categories, tags, payees };
}

interface Results {
  transactions: Transaction[];
  balances: Map<number, number> | null;
}

const FILTER_DEBOUNCE_MS = 250;

export function TransactionsPage() {
  const drillDown = (useLocation().state as DrillDownState | null)?.drillDown ?? null;
  const initialFilters = drillDown?.filters ?? EMPTY_FILTERS;
  const [lookups, setLookups] = useState<Lookups>(EMPTY_LOOKUPS);
  const { accounts, categories, tags, payees } = lookups;
  const [lookupsLoaded, setLookupsLoaded] = useState(false);
  const [filters, setFilters] = useState<FilterState>(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(initialFilters);
  const [showDrillNote, setShowDrillNote] = useState(drillDown !== null);
  const [results, setResults] = useState<Results>({ transactions: [], balances: null });
  const [loadingResults, setLoadingResults] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    fetchLookups()
      .then(setLookups)
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLookupsLoaded(true));
  }, []);

  // Debounce filter changes (mainly typing in search and amount fields).
  useEffect(() => {
    const timer = setTimeout(() => setAppliedFilters(filters), FILTER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters]);

  const { filter, errors: filterErrors } = useMemo(
    () => toRepositoryFilter(appliedFilters, { today: todayIso(), accounts, tags }),
    [appliedFilters, accounts, tags],
  );
  const filterKey = JSON.stringify(filter);

  useEffect(() => {
    const id = ++requestId.current;
    const repoFilter = JSON.parse(filterKey) as typeof filter;
    getDb()
      .then(async (db) => {
        const [transactions, balances] = await Promise.all([
          listTransactions(db, repoFilter),
          repoFilter.accountId === undefined ? null : getRunningBalances(db, repoFilter.accountId),
        ]);
        if (id !== requestId.current) return;
        setResults({ transactions, balances });
        // Drop selections for rows that are no longer listed.
        const visible = new Set(transactions.map((t) => String(t.id)));
        setRowSelection((prev) =>
          Object.fromEntries(Object.entries(prev).filter(([key]) => visible.has(key))),
        );
      })
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => {
        if (id === requestId.current) setLoadingResults(false);
      });
  }, [filterKey, reloadKey]);

  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const tagsById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  const balanceAccountId = filter.accountId ?? null;

  const rows = useMemo<TransactionRowView[]>(
    () =>
      results.transactions.map((txn) => {
        const account = accountsById.get(txn.accountId);
        const toAccount = txn.toAccountId === null ? undefined : accountsById.get(txn.toAccountId);
        const category =
          txn.categoryId === null ? null : (categoriesById.get(txn.categoryId) ?? null);
        const incoming = balanceAccountId !== null && txn.toAccountId === balanceAccountId;
        const signedAmount =
          txn.type === "income" || incoming
            ? txn.amount
            : txn.type === "expense" || balanceAccountId !== null
              ? -txn.amount
              : txn.amount;
        return {
          txn,
          description: txn.payee ?? (txn.type === "transfer" ? "Transfer" : ""),
          category,
          categoryLabel: category ? categoryLabel(category, categoriesById) : "",
          accountLabel: toAccount
            ? `${account?.name ?? "?"} → ${toAccount.name}`
            : (account?.name ?? "?"),
          incoming,
          tags: txn.tagIds.flatMap((id) => tagsById.get(id) ?? []),
          signedAmount,
          currency: account?.currency ?? "INR",
          balance: results.balances?.get(txn.id) ?? null,
        };
      }),
    [results, accountsById, categoriesById, tagsById, balanceAccountId],
  );

  const totals = useMemo(() => {
    const byCurrency = new Map<string, { income: number; expense: number }>();
    for (const row of rows) {
      if (row.txn.type === "transfer") continue;
      const t = byCurrency.get(row.currency) ?? { income: 0, expense: 0 };
      t[row.txn.type] += row.txn.amount;
      byCurrency.set(row.currency, t);
    }
    return [...byCurrency];
  }, [rows]);

  const selectedIds = Object.keys(rowSelection)
    .filter((key) => rowSelection[key])
    .map(Number);

  async function reload(message?: string) {
    setNotice(message ?? null);
    setLookups(await fetchLookups());
    setReloadKey((k) => k + 1);
  }

  async function runBulk(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await reload(await action());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const plural = (n: number) => `${n} transaction${n === 1 ? "" : "s"}`;

  async function saveInline(txn: Transaction, field: InlineField, value: string) {
    setError(null);
    try {
      const db = await getDb();
      await updateTransaction(db, txn.id, applyInlineEdit(txn, field, value, accounts));
      await reload();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
  }

  async function removeOne(txn: Transaction) {
    if (!window.confirm("Delete this transaction? This cannot be undone.")) return;
    await runBulk(async () => {
      const db = await getDb();
      await deleteTransaction(db, txn.id);
      if (editing?.id === txn.id) setEditing(null);
      return "Transaction deleted.";
    });
  }

  function startEdit(txn: Transaction) {
    setEditing(txn);
    setError(null);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const activeAccounts = accounts.filter((a) => !a.isArchived);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Transactions</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Shortcuts: Alt+E expense, Alt+I income, Alt+T transfer, Enter to save, Esc to cancel
          editing. Double-click a date, payee, note, category or amount in the table to edit it.
        </p>
      </div>

      {lookupsLoaded && activeAccounts.length === 0 && !editing ? (
        <Card>
          <CardHeader>
            <CardTitle>Add an account first</CardTitle>
            <CardDescription>
              Transactions belong to an account.{" "}
              <Link to="/accounts" className="text-primary underline underline-offset-4">
                Create an account
              </Link>{" "}
              to start recording.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        lookupsLoaded && (
          <TransactionEntryForm
            key={editing?.id ?? "new"}
            accounts={accounts}
            categories={categories}
            tags={tags}
            payees={payees}
            editing={editing}
            onSaved={async (message) => {
              setEditing(null);
              await reload(message);
            }}
            onCancelEdit={() => setEditing(null)}
          />
        )
      )}

      <Card>
        <CardHeader>
          <CardTitle>All transactions</CardTitle>
          <CardDescription>
            {loadingResults
              ? "Loading…"
              : `${plural(rows.length)}${totals
                  .map(
                    ([currency, t]) =>
                      ` · Income ${formatMoney(t.income, currency)} · Expenses ${formatMoney(t.expense, currency)} · Net ${formatMoney(t.income - t.expense, currency)}`,
                  )
                  .join("")}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <TransactionFilterBar
            value={filters}
            onChange={setFilters}
            accounts={accounts}
            categories={categories}
            tags={tags}
            errors={filterErrors}
          />
          {drillDown && showDrillNote && (
            <div
              className="bg-muted/50 flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm"
              role="status"
            >
              <p>
                Showing transactions from the report <strong>{drillDown.source}</strong>.
                {drillDown.approximate &&
                  " Some report filters (such as several accounts or categories, exclusions or “Other”) can't be applied here, so the list may include extra transactions."}
              </p>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground text-xs underline"
                onClick={() => setShowDrillNote(false)}
              >
                Dismiss
              </button>
            </div>
          )}
          <ErrorAlert message={error} />
          {notice && (
            <p className="text-muted-foreground text-sm" role="status">
              {notice}
            </p>
          )}
          {selectedIds.length > 0 && (
            <BulkActions
              count={selectedIds.length}
              categories={categories}
              tags={tags}
              busy={busy}
              onClear={() => setRowSelection({})}
              onSetCategory={(categoryId) =>
                runBulk(async () => {
                  const db = await getDb();
                  const { updated, skipped } = await setTransactionsCategory(
                    db,
                    selectedIds,
                    categoryId,
                  );
                  return `Updated ${plural(updated)}.${
                    skipped
                      ? ` Skipped ${plural(skipped)} (transfers, or type doesn't match the category).`
                      : ""
                  }`;
                })
              }
              onAddTags={(names) =>
                runBulk(async () => {
                  const db = await getDb();
                  const tagIds = (await getOrCreateTags(db, names)).map((t) => t.id);
                  await addTagsToTransactions(db, selectedIds, tagIds);
                  return `Tagged ${plural(selectedIds.length)}.`;
                })
              }
              onRemoveTags={(names) =>
                runBulk(async () => {
                  const wanted = new Set(names.map((n) => n.toLowerCase()));
                  const tagIds = tags
                    .filter((t) => wanted.has(t.name.toLowerCase()))
                    .map((t) => t.id);
                  const db = await getDb();
                  await removeTagsFromTransactions(db, selectedIds, tagIds);
                  return `Removed tags from ${plural(selectedIds.length)}.`;
                })
              }
              onDelete={async () => {
                if (!window.confirm(`Delete ${plural(selectedIds.length)}? This cannot be undone.`))
                  return;
                await runBulk(async () => {
                  const db = await getDb();
                  const deleted = await deleteTransactions(db, selectedIds);
                  if (editing && selectedIds.includes(editing.id)) setEditing(null);
                  setRowSelection({});
                  return `Deleted ${plural(deleted)}.`;
                });
              }}
            />
          )}
          <TransactionTable
            rows={rows}
            showBalance={balanceAccountId !== null}
            rowSelection={rowSelection}
            onRowSelectionChange={(updater: Updater<RowSelectionState>) =>
              setRowSelection((prev) => (typeof updater === "function" ? updater(prev) : updater))
            }
            categories={categories}
            categoriesById={categoriesById}
            onSave={saveInline}
            onEdit={startEdit}
            onDelete={(txn) => void removeOne(txn)}
          />
        </CardContent>
      </Card>
    </div>
  );
}
