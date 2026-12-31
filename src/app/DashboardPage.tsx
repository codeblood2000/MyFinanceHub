import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { listAccounts, type Account } from "@/db/repositories/accounts";
import { listDashboardReports, type SavedReport } from "@/db/repositories/reports";
import { listTags, type Tag } from "@/db/repositories/tags";
import { reportDefinitionSchema } from "@/reports/definition";
import { tableRows } from "@/reports/present";
import type { ReportResult } from "@/reports/query";
import { formatRange } from "@/reports/timeframe";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ErrorAlert } from "./components";
import { errorMessage } from "./formStyles";
import { formatPercent } from "./reports/reportFormat";
import { loadReport } from "./reports/reportData";
import { ReportView } from "./reports/ReportView";

const MONTH_SUMMARY = reportDefinitionSchema.parse({
  timeframe: { preset: "this_month" },
  types: ["income", "expense"],
  groupBy: ["type"],
  compareTo: "previous_period",
});

interface Summary {
  currency: string;
  income: number;
  expense: number;
  previousIncome: number;
  previousExpense: number;
  range: string;
}

function summarise(result: ReportResult): Summary | null {
  const currency = result.currencies[0];
  if (!currency) return null;
  const rows = tableRows(result, currency);
  const get = (type: string, previous: boolean) => {
    const row = rows.find((r) => r.keys[0] === type);
    return (previous ? row?.previous : row?.amount) ?? 0;
  };
  return {
    currency,
    income: get("income", false),
    expense: get("expense", false),
    previousIncome: get("income", true),
    previousExpense: get("expense", true),
    range: formatRange(result.range),
  };
}

const savingsRate = (income: number, expense: number) =>
  income > 0 ? ((income - expense) / income) * 100 : null;

interface DashboardData {
  accounts: Account[];
  reports: SavedReport[];
  tags: Tag[];
  summary: Summary | null;
}

async function fetchDashboard(): Promise<DashboardData> {
  const db = await getDb();
  const [accounts, reports, tags, month] = await Promise.all([
    listAccounts(db),
    listDashboardReports(db),
    listTags(db),
    loadReport(MONTH_SUMMARY),
  ]);
  return { accounts, reports, tags, summary: summarise(month) };
}

function Stat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "good" | "bad";
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle
          className={cn(
            "text-2xl tabular-nums",
            tone === "good" && "text-emerald-600",
            tone === "bad" && "text-destructive",
          )}
        >
          {value}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-muted-foreground px-4 text-xs">{detail}</CardContent>
    </Card>
  );
}

const versus = (current: number, previous: number, currency: string) =>
  previous
    ? `${formatPercent(((current - previous) / previous) * 100)} vs last month (${formatMoney(previous, currency)})`
    : "No data last month";

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDashboard()
      .then(setData)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  if (error) return <ErrorAlert message={error} />;
  if (!data) return <p className="text-muted-foreground text-sm">Loading dashboard…</p>;

  const { summary, accounts, reports, tags } = data;
  const net = summary ? summary.income - summary.expense : 0;
  const rate = summary ? savingsRate(summary.income, summary.expense) : null;
  const previousRate = summary
    ? savingsRate(summary.previousIncome, summary.previousExpense)
    : null;
  const totals = new Map<string, number>();
  for (const a of accounts) totals.set(a.currency, (totals.get(a.currency) ?? 0) + a.balance);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-muted-foreground text-sm">{summary?.range ?? "This month"}</p>
      </div>

      {summary ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            label="Income this month"
            value={formatMoney(summary.income, summary.currency)}
            detail={versus(summary.income, summary.previousIncome, summary.currency)}
          />
          <Stat
            label="Expenses this month"
            value={formatMoney(summary.expense, summary.currency)}
            detail={versus(summary.expense, summary.previousExpense, summary.currency)}
          />
          <Stat
            label="Net savings"
            value={formatMoney(net, summary.currency)}
            tone={net >= 0 ? "good" : "bad"}
            detail={`Last month ${formatMoney(summary.previousIncome - summary.previousExpense, summary.currency)}`}
          />
          <Stat
            label="Savings rate"
            value={rate === null ? "—" : `${rate.toFixed(1)}%`}
            tone={rate === null ? undefined : rate >= 0 ? "good" : "bad"}
            detail={
              previousRate === null
                ? "No income last month"
                : `Last month ${previousRate.toFixed(1)}%`
            }
          />
        </div>
      ) : (
        <Card>
          <CardContent className="text-muted-foreground py-6 text-sm">
            No income or expenses this month yet.{" "}
            <Link to="/transactions" className="text-foreground underline">
              Add a transaction
            </Link>
            .
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Account balances</CardTitle>
            <CardDescription>
              {[...totals]
                .map(([currency, total]) => `Total ${formatMoney(total, currency)}`)
                .join(" · ") || "No accounts yet"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {accounts.map((account) => (
                <li key={account.id} className="flex justify-between gap-3 py-2">
                  <span className="truncate">{account.name}</span>
                  <span className={cn("tabular-nums", account.balance < 0 && "text-destructive")}>
                    {formatMoney(account.balance, account.currency)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        {reports.map((report) => (
          <Card
            key={report.id}
            className={cn(report.definition.groupBy.length > 1 && "xl:col-span-2")}
          >
            <CardHeader>
              <CardTitle>
                <Link to={`/reports/${report.id}`} className="hover:underline">
                  {report.name}
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ReportView definition={report.definition} title={report.name} tags={tags} compact />
            </CardContent>
          </Card>
        ))}
      </div>

      {reports.length === 0 && (
        <p className="text-muted-foreground text-sm">
          Pin reports from the{" "}
          <Link to="/reports" className="underline">
            Reports
          </Link>{" "}
          page to show them here.
        </p>
      )}
    </div>
  );
}
