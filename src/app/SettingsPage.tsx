import { useEffect, useState } from "react";
import { appConfigDir, join } from "@tauri-apps/api/path";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { checkDbHealth, getDb, type DbHealth } from "@/db/client";
import { getFinancialYearStartMonth, setFinancialYearStartMonth } from "@/db/repositories/settings";
import { fieldClass, labelClass } from "./formStyles";

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2026, i, 1)).toLocaleString("en-IN", { month: "long", timeZone: "UTC" }),
);

type Status =
  | { state: "loading" }
  | { state: "ok"; health: DbHealth; dbPath: string }
  | { state: "error"; message: string };

export function SettingsPage() {
  const [status, setStatus] = useState<Status>({ state: "loading" });
  const [fyStart, setFyStart] = useState<number | null>(null);
  const [fyError, setFyError] = useState<string | null>(null);

  useEffect(() => {
    getDb()
      .then(getFinancialYearStartMonth)
      .then(setFyStart)
      .catch((err: unknown) => setFyError(String(err)));
  }, []);

  const changeFyStart = (month: number) => {
    setFyStart(month);
    setFyError(null);
    getDb()
      .then((db) => setFinancialYearStartMonth(db, month))
      .catch((err: unknown) => setFyError(String(err)));
  };

  useEffect(() => {
    Promise.all([checkDbHealth(), appConfigDir().then((dir) => join(dir, "finance.db"))])
      .then(([health, dbPath]) => setStatus({ state: "ok", health, dbPath }))
      .catch((err: unknown) => setStatus({ state: "error", message: String(err) }));
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Reports</CardTitle>
          <CardDescription>
            Used by the “This financial year” and “Last financial year” report timeframes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <label className={labelClass}>
            Financial year starts in
            <select
              className={`${fieldClass} max-w-xs`}
              value={fyStart ?? ""}
              disabled={fyStart === null}
              onChange={(e) => changeFyStart(Number(e.target.value))}
            >
              {MONTHS.map((month, i) => (
                <option key={month} value={i + 1}>
                  {month}
                </option>
              ))}
            </select>
          </label>
          {fyError && <p className="text-destructive text-sm">{fyError}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Database
            {status.state === "ok" && <Badge>Connected</Badge>}
            {status.state === "error" && <Badge variant="destructive">Error</Badge>}
          </CardTitle>
          <CardDescription>All data is stored locally in a single SQLite file.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {status.state === "loading" && <p>Checking database…</p>}
          {status.state === "error" && <p className="text-destructive">{status.message}</p>}
          {status.state === "ok" && (
            <>
              <p>
                <span className="text-muted-foreground">Location: </span>
                <code>{status.dbPath}</code>
              </p>
              <p>
                <span className="text-muted-foreground">SQLite version: </span>
                {status.health.sqliteVersion}
              </p>
              <p>
                <span className="text-muted-foreground">Last opened: </span>
                {new Date(status.health.lastOpenedAt).toLocaleString()}
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
