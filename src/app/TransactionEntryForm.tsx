import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import type { Account } from "@/db/repositories/accounts";
import type { Category } from "@/db/repositories/categories";
import { getOrCreateTags, type Tag } from "@/db/repositories/tags";
import {
  createTransaction,
  updateTransaction,
  type Transaction,
  type TransactionType,
} from "@/db/repositories/transactions";
import { toDecimalString } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ErrorAlert } from "./components";
import { errorMessage, fieldClass, labelClass } from "./formStyles";
import { TagPicker } from "./TagPicker";
import {
  categoryLabel,
  toTransactionInput,
  todayIso,
  type TransactionForm,
} from "./transactionForm";

const LAST_ACCOUNT_KEY = "myfinancehub.lastAccountId";

const TYPES: { type: TransactionType; label: string; shortcut: string }[] = [
  { type: "expense", label: "Expense", shortcut: "E" },
  { type: "income", label: "Income", shortcut: "I" },
  { type: "transfer", label: "Transfer", shortcut: "T" },
];

function defaultAccountId(accounts: Account[]): number | null {
  const stored = Number(localStorage.getItem(LAST_ACCOUNT_KEY));
  const active = accounts.filter((a) => !a.isArchived);
  return active.find((a) => a.id === stored)?.id ?? active[0]?.id ?? null;
}

function initialForm(
  editing: Transaction | null,
  accounts: Account[],
  categoriesById: Map<number, Category>,
  tags: Tag[],
): TransactionForm {
  if (!editing) {
    return {
      type: "expense",
      date: todayIso(),
      amount: "",
      accountId: defaultAccountId(accounts),
      toAccountId: null,
      categoryText: "",
      payee: "",
      note: "",
      tagNames: [],
    };
  }
  const account = accounts.find((a) => a.id === editing.accountId);
  const category = editing.categoryId === null ? undefined : categoriesById.get(editing.categoryId);
  const tagsById = new Map(tags.map((t) => [t.id, t]));
  return {
    type: editing.type,
    date: editing.date,
    amount: toDecimalString(editing.amount, account?.currency),
    accountId: editing.accountId,
    toAccountId: editing.toAccountId,
    categoryText: category ? categoryLabel(category, categoriesById) : "",
    payee: editing.payee ?? "",
    note: editing.note ?? "",
    tagNames: editing.tagIds.flatMap((id) => tagsById.get(id)?.name ?? []),
  };
}

/**
 * Keyboard-first entry form. Render with `key={editing?.id ?? "new"}` so switching between
 * new and edited transactions starts from fresh state.
 */
export function TransactionEntryForm({
  accounts,
  categories,
  tags,
  payees,
  editing,
  onSaved,
  onCancelEdit,
}: {
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  payees: string[];
  editing: Transaction | null;
  onSaved: (message: string) => Promise<void>;
  onCancelEdit: () => void;
}) {
  const categoriesById = new Map(categories.map((c) => [c.id, c]));
  const [form, setForm] = useState<TransactionForm>(() =>
    initialForm(editing, accounts, categoriesById, tags),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const editingId = editing?.id ?? null;

  useEffect(() => amountRef.current?.focus(), []);

  const accountOptions = accounts.filter(
    (a) => !a.isArchived || a.id === form.accountId || a.id === form.toAccountId,
  );
  const categoryOptions = categories
    .filter((c) => c.kind === form.type && !c.isArchived)
    .map((c) => categoryLabel(c, categoriesById))
    .sort((x, y) => x.localeCompare(y));
  const currency = accounts.find((a) => a.id === form.accountId)?.currency ?? "INR";

  function setType(type: TransactionType) {
    setForm((f) =>
      f.type === type
        ? f
        : { ...f, type, categoryText: "", toAccountId: type === "transfer" ? f.toAccountId : null },
    );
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
        onCancelEdit();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function cancelEdit() {
    onCancelEdit();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const input = toTransactionInput(form, accounts, categories);
      const db = await getDb();
      const tagIds = (await getOrCreateTags(db, form.tagNames)).map((t) => t.id);
      if (editingId === null) await createTransaction(db, { ...input, tagIds });
      else await updateTransaction(db, editingId, { ...input, tagIds });
      localStorage.setItem(LAST_ACCOUNT_KEY, String(input.accountId));
      // Keep type, date and accounts for quick successive entry.
      setForm({
        ...initialForm(null, accounts, categoriesById, tags),
        type: form.type,
        date: form.date,
        accountId: form.accountId,
        toAccountId: form.toAccountId,
      });
      await onSaved(editingId === null ? "Transaction added." : "Transaction updated.");
      amountRef.current?.focus();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{editingId === null ? "New transaction" : "Edit transaction"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ErrorAlert message={error} />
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
            <Button type="submit" disabled={saving}>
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
  );
}
