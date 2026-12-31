import { useEffect, useState, type FormEvent } from "react";
import { Archive, Check, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import {
  ACCOUNT_TYPES,
  createAccount,
  deleteAccount,
  listAccounts,
  setAccountArchived,
  updateAccount,
  type Account,
  type AccountInput,
  type AccountType,
} from "@/db/repositories/accounts";
import { formatMoney, parseMoney, toDecimalString } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ErrorAlert, IconAction } from "./components";
import {
  errorMessage,
  fieldClass,
  fillHeightClass,
  formCardClass,
  formListGridClass,
  labelClass,
  listBodyClass,
  listCardClass,
} from "./formStyles";

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: "Bank",
  cash: "Cash",
  credit_card: "Credit card",
  wallet: "Wallet",
  investment: "Investment",
  loan: "Loan",
};

interface AccountForm {
  name: string;
  type: AccountType;
  currency: string;
  openingBalance: string;
}

const emptyForm = (): AccountForm => ({
  name: "",
  type: "bank",
  currency: "INR",
  openingBalance: "0.00",
});

export function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [form, setForm] = useState<AccountForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const visibleAccounts = includeArchived
    ? accounts
    : accounts.filter((account) => !account.isArchived);

  async function refreshAccounts() {
    const db = await getDb();
    // Always load archived accounts too; the "Show archived" checkbox filters client-side.
    setAccounts(await listAccounts(db, { includeArchived: true }));
  }

  useEffect(() => {
    getDb()
      .then((db) => listAccounts(db, { includeArchived: true }))
      .then(setAccounts)
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  function startEditing(account: Account) {
    setEditingId(account.id);
    setForm({
      name: account.name,
      type: account.type,
      currency: account.currency,
      openingBalance: toDecimalString(account.openingBalance, account.currency),
    });
    setError(null);
  }

  function cancelEditing() {
    setEditingId(null);
    setForm(emptyForm());
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const input: AccountInput = {
        name: form.name,
        type: form.type,
        currency: form.currency.toUpperCase(),
        openingBalance: parseMoney(form.openingBalance, form.currency.toUpperCase()),
      };
      const db = await getDb();
      if (editingId === null) await createAccount(db, input);
      else await updateAccount(db, editingId, input);
      cancelEditing();
      await refreshAccounts();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchived(account: Account) {
    setError(null);
    try {
      const db = await getDb();
      await setAccountArchived(db, account.id, !account.isArchived);
      await refreshAccounts();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function removeAccount(account: Account) {
    if (!window.confirm(`Delete "${account.name}"? This cannot be undone.`)) return;
    setError(null);
    try {
      const db = await getDb();
      await deleteAccount(db, account.id);
      if (editingId === account.id) cancelEditing();
      await refreshAccounts();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className={cn("space-y-6", fillHeightClass)}>
      <div>
        <h1 className="text-2xl font-semibold">Accounts</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Manage accounts and track balances from their opening amounts and transactions.
        </p>
      </div>

      <ErrorAlert message={error} />

      <div className={formListGridClass}>
        <Card className={listCardClass}>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>All accounts</CardTitle>
              <CardDescription>Balances are shown in each account’s currency.</CardDescription>
            </div>
            <label className="text-muted-foreground flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(event) => setIncludeArchived(event.target.checked)}
              />
              Show archived
            </label>
          </CardHeader>
          <CardContent className={listBodyClass}>
            {loading ? (
              <p className="text-muted-foreground py-6 text-center">Loading accounts…</p>
            ) : visibleAccounts.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center">
                {includeArchived
                  ? "No accounts yet."
                  : "No active accounts. Add one to get started."}
              </p>
            ) : (
              <div className="divide-y">
                {visibleAccounts.map((account) => (
                  <div
                    key={account.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium">{account.name}</p>
                        {account.isArchived && <Badge variant="secondary">Archived</Badge>}
                      </div>
                      <p className="text-muted-foreground mt-1 text-sm">
                        {ACCOUNT_TYPE_LABELS[account.type]} · {account.currency}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <p className="min-w-28 text-right font-medium tabular-nums">
                        {formatMoney(account.balance, account.currency)}
                      </p>
                      <div className="flex items-center gap-1">
                        <IconAction
                          label={`Edit ${account.name}`}
                          onClick={() => startEditing(account)}
                        >
                          <Pencil />
                        </IconAction>
                        <IconAction
                          label={`${account.isArchived ? "Restore" : "Archive"} ${account.name}`}
                          onClick={() => void toggleArchived(account)}
                        >
                          {account.isArchived ? <RotateCcw /> : <Archive />}
                        </IconAction>
                        <IconAction
                          label={`Delete ${account.name}`}
                          onClick={() => void removeAccount(account)}
                        >
                          <Trash2 />
                        </IconAction>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className={formCardClass}>
          <CardHeader>
            <CardTitle>{editingId === null ? "Add account" : "Edit account"}</CardTitle>
            <CardDescription>
              Enter the starting balance; negative balances are supported.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
              <label className={labelClass}>
                Name
                <input
                  required
                  maxLength={100}
                  autoComplete="off"
                  className={fieldClass}
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                Type
                <select
                  className={fieldClass}
                  value={form.type}
                  onChange={(event) => {
                    const type = ACCOUNT_TYPES.find((option) => option === event.target.value);
                    if (type) setForm({ ...form, type });
                  }}
                >
                  {ACCOUNT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {ACCOUNT_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Currency
                <input
                  required
                  pattern="[A-Za-z]{3}"
                  title="Enter a 3-letter ISO currency code, such as INR or USD"
                  maxLength={3}
                  className={`${fieldClass} uppercase`}
                  value={form.currency}
                  onChange={(event) => setForm({ ...form, currency: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                Opening balance
                <input
                  required
                  inputMode="decimal"
                  className={fieldClass}
                  value={form.openingBalance}
                  onChange={(event) => setForm({ ...form, openingBalance: event.target.value })}
                />
              </label>
              <div className="flex gap-2">
                <Button type="submit" disabled={saving}>
                  {editingId === null ? <Plus /> : <Check />}
                  {saving ? "Saving…" : editingId === null ? "Add account" : "Save changes"}
                </Button>
                {editingId !== null && (
                  <Button type="button" variant="outline" onClick={cancelEditing}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
