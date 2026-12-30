import { useEffect, useState } from "react";
import { appConfigDir, join } from "@tauri-apps/api/path";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { checkDbHealth, type DbHealth } from "@/db/client";

type Status =
  | { state: "loading" }
  | { state: "ok"; health: DbHealth; dbPath: string }
  | { state: "error"; message: string };

export function SettingsPage() {
  const [status, setStatus] = useState<Status>({ state: "loading" });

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
