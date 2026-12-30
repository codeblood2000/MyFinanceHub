import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, Pencil, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { listAccounts, type Account } from "@/db/repositories/accounts";
import { listCategories, type Category } from "@/db/repositories/categories";
import { getOrCreateTags, listTags, type Tag } from "@/db/repositories/tags";
import {
  createTransaction,
  deleteTransaction,
  listPayees,
  listTransactions,
  updateTransaction,
  type Transaction,
  type TransactionType,
} from "@/db/repositories/transactions";
import { formatMoney, toDecimalString } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CategoryIcon, ErrorAlert, IconAction } from "./components";
import { errorMessage, fieldClass, labelClass } from "./formStyles";
import { TagPicker } from "./TagPicker";
import {
  categoryLabel,
  toTransactionInput,
  todayIso,
  type TransactionForm,
} from "./transactionForm";

const RECENT_LIMIT = 25;
const LAST_ACCOUNT_KEY = "myfinancehub.lastAccountId";

const TYPES: { type: TransactionType; label: string; shortcut: string }[] = [
  { type: "expense", label: "Expense", shortcut: "E" },
  { type: "income", label: "Income", shortcut: "I" },
  { type: "transfer", label: "Transfer", shortcut: "T" },
];

const storedAccountId = (): number | null => {
  const value = Number(localStorage.getItem(LAST_ACCOUNT_KEY));
  return Number.isInteger(value) && value > 0 ? value : null;
};

const emptyForm = (keep: Partial<TransactionForm> = {}): TransactionForm => ({
  type: "expense",
  date: todayIso(),
  amount: "",
  accountId: storedAccountId(),
  toAccountId: null,
  categoryText: "",
  payee: "",
  note: "",
  tagNames: [],
  ...keep,
});

interface PageData {
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  payees: string[];
  recent: Transaction[];
}

const EMPTY_DATA: PageData = { accounts: [], categories: [], tags: [], payees: [], recent: [] };

async function fetchPageData(): Promise<PageData> {
  const db = await getDb();
  const [accounts, categories, tags, payees, recent] = await Promise.all([
    listAccounts(db, { includeArchived: true }),
    listCategories(db, { includeArchived: true }),
    listTags(db),
    listPayees(db),
    listTransactions(db, { limit: RECENT_LIMIT }),
  ]);
  return { accounts, categories, tags, payees, recent };
}

export function TransactionsPage() {
  const [data, setData] = useState<PageData>(EMPTY_DATA);
  const { accounts, categories, tags, payees, recent } = data;
  const [form, setForm] = useState<TransactionForm>(() => emptyForm());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  async function loadAll() {
    setData(await fetchPageData());
  }

  useEffect(() => {
    fetchPageData()
      .then((loaded) => {
        setData(loaded);
        const active = loaded.accounts.filter((a) => !a.isArchived);
        // Fall back to the first active account if the remembered one is gone or archived.
        setForm((f) =>
          active.some((a) => a.id === f.accountId) ? f : { ...f, accountId: active[0]?.id ?? null },
        );
      })
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
    amountRef.current?.focus();
  }, []);

  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const tagsById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);

  const accountOptions = accounts.filter(
    (a) => !a.isArchived || a.id === form.accountId || a.id === form.toAccountId,
  );
  const categoryOptions = categories
    .filter((c) => c.kind === form.type && !c.isArchived)
    .map((c) => categoryLabel(c, categoriesById))
    .sort((x, y) => x.localeCompare(y));
  const currency = accountsById.get(form.accountId ?? -1)?.currency ?? "INR";

  function setType(type: TransactionType) {
    setForm((f) =>
      f.type === type
        ? f
        : { ...f, type, categoryText: "", toAccountId: type === "transfer" ? f.toAccountId : null },
    );
  }

  function cancelEdit() {
    setEditingId(null);
    setForm((f) => emptyForm({ type: f.type, date: f.date, accountId: f.accountId }));
    setError(null);
    amountRef.current?.focus();
  }

  // Keyboard shortcuts: Alt+E / Alt+I / Alt+T switch type, Escape cancels editing.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        const match = TYPES.find((t) => t.shortcut.toLowerCase() === event.key.toLowerCase());
        if (match) {
          event.preventDefault();
          setType(match.type);
        }
      } else if (event.key === "Escape" && editingId !== null) {
        cancelEdit();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function startEdit(txn: Transaction) {
    const account = accountsById.get(txn.accountId);
    const category = txn.categoryId === null ? undefined : categoriesById.get(txn.categoryId);
    setEditingId(txn.id);
    setForm({
      type: txn.type,
      date: txn.date,
      amount: toDecimalString(txn.amount, account?.currency),
      accountId: txn.accountId,
      toAccountId: txn.toAccountId,
      categoryText: category ? categoryLabel(category, categoriesById) : "",
      payee: txn.payee ?? "",
      note: txn.note ?? "",
      tagNames: txn.tagIds.flatMap((id) => tagsById.get(id)?.name ?? []),
    });
    setError(null);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
    amountRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const input = toTransactionInput(form, accounts, categories);
      const db = await getDb();
      const tagIds = (await getOrCreateTags(db, form.tagNames)).map((t) => t.id);
      if (editingId === null) await createTransaction(db, { ...input, tagIds });
      else await updateTransaction(db, editingId, { ...input, tagIds });
      localStorage.setItem(LAST_ACCOUNT_KEY, String(input.accountId));
      setNotice(editingId === null ? "Transaction added." : "Transaction updated.");
      setEditingId(null);
      setForm(
        emptyForm({
          type: form.type,
          date: form.date,
          accountId: form.accountId,
          toAccountId: form.toAccountId,
        }),
      );
      await loadAll();
      amountRef.current?.focus();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(txn: Transaction) {
    if (!window.confirm("Delete this transaction? This cannot be undone.")) return;
    setError(null);
    setNotice(null);
    try {
      const db = await getDb();
      await deleteTransaction(db, txn.id);
      if (editingId === txn.id) cancelEdit();
      await loadAll();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const activeAccounts = accounts.filter((a) => !a.isArchived);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Transactions</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Record income, expenses and transfers. Shortcuts: Alt+E expense, Alt+I income, Alt+T
          transfer, Enter to save, Esc to cancel editing.
        </p>
      </div>

      <ErrorAlert message={error} />
      {notice && (
        <p className="text-muted-foreground text-sm" role="status">
          {notice}
        </p>
      )}

      {!loading && activeAccounts.length === 0 ? (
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
        <Card>
          <CardHeader>
            <CardTitle>{editingId === null ? "New transaction" : "Edit transaction"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
              <div
                role="radiogroup"
                aria-label="Transaction type"
                className="bg-muted inline-flex rounded-lg p-1"
              >
                {TYPES.map(({ type, label, shortcut }) => (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={form.type === type}
                    aria-keyshortcuts={`Alt+${shortcut}`}
                    title={`${label} (Alt+${shortcut})`}
                    className={cn(
                      "rounded-md px-3 py-1 text-sm transition-colors",
                      form.type === type
                        ? "bg-background font-medium shadow-sm"
                        : "text-muted-foreground",
                    )}
                    onClick={() => setType(type)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <label className={labelClass}>
                  Amount ({currency})
                  <input
                    ref={amountRef}
                    required
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    className={cn(fieldClass, "tabular-nums")}
                    value={form.amount}
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                  />
                </label>
                <label className={labelClass}>
                  Date
                  <input
                    required
                    type="date"
                    className={fieldClass}
                    value={form.date}
                    onChange={(event) => setForm({ ...form, date: event.target.value })}
                  />
                </label>
                <label className={labelClass}>
                  {form.type === "transfer" ? "From account" : "Account"}
                  <select
                    required
                    className={fieldClass}
                    value={form.accountId ?? ""}
                    onChange={(event) =>
                      setForm({ ...form, accountId: Number(event.target.value) || null })
                    }
                  >
                    <option value="">Choose…</option>
                    {accountOptions.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {a.isArchived ? " (archived)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {form.type === "transfer" ? (
                  <label className={labelClass}>
                    To account
                    <select
                      required
                      className={fieldClass}
                      value={form.toAccountId ?? ""}
                      onChange={(event) =>
                        setForm({ ...form, toAccountId: Number(event.target.value) || null })
                      }
                    >
                      <option value="">Choose…</option>
                      {accountOptions
                        .filter((a) => a.id !== form.accountId)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                            {a.isArchived ? " (archived)" : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : (
                  <label className={labelClass}>
                    Category
                    <input
                      list="transaction-categories"
                      autoComplete="off"
                      placeholder="Type to search…"
                      className={fieldClass}
                      value={form.categoryText}
                      onChange={(event) => setForm({ ...form, categoryText: event.target.value })}
                    />
                    <datalist id="transaction-categories">
                      {categoryOptions.map((label) => (
                        <option key={label} value={label} />
                      ))}
                    </datalist>
                  </label>
                )}
                {form.type !== "transfer" && (
                  <label className={labelClass}>
                    Payee
                    <input
                      list="transaction-payees"
                      autoComplete="off"
                      maxLength={200}
                      className={fieldClass}
                      value={form.payee}
                      onChange={(event) => setForm({ ...form, payee: event.target.value })}
                    />
                    <datalist id="transaction-payees">
                      {payees.map((payee) => (
                        <option key={payee} value={payee} />
                      ))}
                    </datalist>
                  </label>
                )}
                <div className={cn(labelClass, form.type === "transfer" ? "md:col-span-2" : "")}>
                  <label htmlFor="transaction-tags">Tags</label>
                  <TagPicker
                    id="transaction-tags"
                    tags={tags}
                    value={form.tagNames}
                    onChange={(tagNames) => setForm({ ...form, tagNames })}
                  />
                </div>
                <label className={cn(labelClass, "md:col-span-2")}>
                  Note
                  <input
                    autoComplete="off"
                    maxLength={1000}
                    className={fieldClass}
                    value={form.note}
                    onChange={(event) => setForm({ ...form, note: event.target.value })}
                  />
                </label>
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={saving || loading}>
                  {editingId === null ? <Plus /> : <Check />}
                  {saving ? "Saving…" : editingId === null ? "Add transaction" : "Save changes"}
                </Button>
                {editingId !== null && (
                  <Button type="button" variant="outline" onClick={cancelEdit}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recent transactions</CardTitle>
          <CardDescription>
            The latest {RECENT_LIMIT}. Full search and filtering arrive in Phase 3.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-muted-foreground py-6 text-center">Loading transactions…</p>
          ) : recent.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center">No transactions yet.</p>
          ) : (
            <ul className="divide-y">
              {recent.map((txn) => {
                const account = accountsById.get(txn.accountId);
                const toAccount =
                  txn.toAccountId === null ? undefined : accountsById.get(txn.toAccountId);
                const category =
                  txn.categoryId === null ? undefined : categoriesById.get(txn.categoryId);
                const title =
                  txn.type === "transfer"
                    ? "Transfer"
                    : txn.payee || (category ? category.name : "Uncategorised");
                const amount = formatMoney(txn.amount, account?.currency);
                return (
                  <li
                    key={txn.id}
                    className={cn(
                      "flex flex-col gap-2 py-3 sm:flex-row sm:items-center",
                      editingId === txn.id && "bg-muted/50 -mx-2 rounded-md px-2",
                    )}
                  >
                    <span className="text-muted-foreground w-24 shrink-0 text-sm tabular-nums">
                      {txn.date}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {category && <CategoryIcon icon={category.icon} color={category.color} />}
                        <span className="truncate font-medium">{title}</span>
                        {txn.tagIds.map((id) => (
                          <Badge key={id} variant="secondary">
                            #{tagsById.get(id)?.name}
                          </Badge>
                        ))}
                      </div>
                      <p className="text-muted-foreground flex items-center gap-1 truncate text-sm">
                        {account?.name}
                        {toAccount && (
                          <>
                            <ArrowRight className="size-3" />
                            {toAccount.name}
                          </>
                        )}
                        {txn.type !== "transfer" && category && txn.payee && ` · ${category.name}`}
                        {txn.note && ` · ${txn.note}`}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "font-medium tabular-nums sm:min-w-28 sm:text-right",
                        txn.type === "income" && "text-green-600 dark:text-green-400",
                      )}
                    >
                      {txn.type === "expense"
                        ? `−${amount}`
                        : txn.type === "income"
                          ? `+${amount}`
                          : amount}
                    </span>
                    <div className="flex items-center">
                      <IconAction label="Edit transaction" onClick={() => startEdit(txn)}>
                        <Pencil />
                      </IconAction>
                      <IconAction label="Delete transaction" onClick={() => void remove(txn)}>
                        <Trash2 />
                      </IconAction>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
