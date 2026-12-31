import { useEffect, useMemo, useState } from "react";
import { NavLink, useNavigate, useParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileDown,
  Pin,
  PinOff,
  Plus,
  Printer,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db/client";
import { listAccounts, type Account } from "@/db/repositories/accounts";
import { listCategories, type Category } from "@/db/repositories/categories";
import {
  createReport,
  deleteReport,
  duplicateReport,
  listReports,
  moveDashboardReport,
  setReportPinned,
  updateReport,
  type SavedReport,
} from "@/db/repositories/reports";
import { listTags, type Tag } from "@/db/repositories/tags";
import {
  DEFAULT_REPORT,
  reportDefinitionSchema,
  type ReportDefinition,
} from "@/reports/definition";
import { reportCsv } from "@/reports/present";
import type { ReportResult } from "@/reports/query";
import { formatRange } from "@/reports/timeframe";
import { cn } from "@/lib/utils";
import { ErrorAlert, IconAction } from "../components";
import { errorMessage } from "../formStyles";
import { ReportBuilder } from "./ReportBuilder";
import { saveCsv } from "./reportData";
import { ReportView } from "./ReportView";

interface Lookups {
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
}

async function fetchPageData(): Promise<{ lookups: Lookups; reports: SavedReport[] }> {
  const db = await getDb();
  const [accounts, categories, tags, reports] = await Promise.all([
    listAccounts(db, { includeArchived: true }),
    listCategories(db, { includeArchived: true }),
    listTags(db),
    listReports(db),
  ]);
  return { lookups: { accounts, categories, tags }, reports };
}

const DEBOUNCE_MS = 250;

export function ReportsPage() {
  const { reportId } = useParams();
  const navigate = useNavigate();
  const [lookups, setLookups] = useState<Lookups>({ accounts: [], categories: [], tags: [] });
  const [reports, setReports] = useState<SavedReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    fetchPageData()
      .then((data) => {
        setLookups(data.lookups);
        setReports(data.reports);
      })
      .catch((err: unknown) => setError(errorMessage(err)));

  useEffect(() => {
    fetchPageData()
      .then((data) => {
        setLookups(data.lookups);
        setReports(data.reports);
      })
      .catch((err: unknown) => setError(errorMessage(err)));
  }, []);

  const isNew = reportId === "new";
  const selected = reports?.find((r) => String(r.id) === reportId) ?? null;

  // /reports opens the first saved report (or a new one when there are none).
  useEffect(() => {
    if (reports && reportId === undefined) {
      navigate(reports.length ? `/reports/${reports[0].id}` : "/reports/new", { replace: true });
    }
  }, [reports, reportId, navigate]);

  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <aside className="shrink-0 space-y-3 xl:w-60 print:hidden">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Reports</h1>
          <IconAction label="New report" onClick={() => navigate("/reports/new")}>
            <Plus />
          </IconAction>
        </div>
        <nav aria-label="Saved reports" className="flex flex-wrap gap-1 xl:flex-col xl:gap-0.5">
          {reports?.map((report) => (
            <NavLink
              key={report.id}
              to={`/reports/${report.id}`}
              className={({ isActive }) =>
                cn(
                  "hover:bg-muted flex items-center gap-2 rounded-md px-3 py-2 text-sm",
                  isActive && "bg-muted font-medium",
                )
              }
            >
              <span className="flex-1 truncate">{report.name}</span>
              {report.dashboardPosition !== null && (
                <Pin className="text-muted-foreground size-3.5" aria-label="On dashboard" />
              )}
            </NavLink>
          ))}
          {isNew && (
            <span className="bg-muted rounded-md px-3 py-2 text-sm font-medium">New report</span>
          )}
        </nav>
      </aside>

      <div className="min-w-0 flex-1 space-y-4">
        <ErrorAlert message={error} />
        {reports && (isNew || selected) && (
          <ReportEditor
            key={isNew ? "new" : selected!.id}
            report={isNew ? null : selected}
            lookups={lookups}
            onSaved={async (saved) => {
              await refresh();
              navigate(`/reports/${saved.id}`);
            }}
            onChanged={refresh}
            onDeleted={async () => {
              await refresh();
              navigate("/reports", { replace: true });
            }}
          />
        )}
        {reports && !isNew && reportId !== undefined && !selected && (
          <p className="text-muted-foreground text-sm">This report no longer exists.</p>
        )}
      </div>
    </div>
  );
}

function ReportEditor({
  report,
  lookups,
  onSaved,
  onChanged,
  onDeleted,
}: {
  report: SavedReport | null;
  lookups: Lookups;
  onSaved: (report: SavedReport) => Promise<void>;
  onChanged: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const [name, setName] = useState(report?.name ?? "New report");
  const [definition, setDefinition] = useState<ReportDefinition>(
    report?.definition ?? DEFAULT_REPORT,
  );
  const [applied, setApplied] = useState<ReportDefinition>(definition);
  const [showBuilder, setShowBuilder] = useState(report === null);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(report?.definitionError ?? null);
  const [notice, setNotice] = useState<string | null>(null);

  const validation = useMemo(() => reportDefinitionSchema.safeParse(definition), [definition]);
  const errors = validation.success ? [] : validation.error.issues.map((i) => i.message);

  // Re-run only valid definitions, after typing pauses.
  useEffect(() => {
    if (!validation.success) return;
    const timer = setTimeout(() => setApplied(validation.data), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [validation]);

  const dirty =
    report === null ||
    name.trim() !== report.name ||
    JSON.stringify(definition) !== JSON.stringify(report.definition);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!validation.success) throw new Error(errors[0]);
      const db = await getDb();
      const saved = report
        ? await updateReport(db, report.id, { name, definition: validation.data })
        : await createReport(db, { name, definition: validation.data });
      await onSaved(saved);
    });

  const exportCsv = () =>
    run(async () => {
      if (!result) return;
      const path = await saveCsv(name, reportCsv(result));
      if (path) setNotice(`Exported to ${path}`);
    });

  const pinned = report?.dashboardPosition != null;

  return (
    <>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-64 flex-1 space-y-1">
          <input
            aria-label="Report name"
            className="hover:border-input focus:border-input -ml-2 w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-xl font-semibold print:border-0"
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="text-muted-foreground text-sm">
            {formatRange(result?.range ?? null)}
            {result?.compare && ` · compared with ${formatRange(result.compare.range)}`}
            {pinned && (
              <Badge variant="secondary" className="ml-2 print:hidden">
                On dashboard
              </Badge>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 print:hidden">
          <Button
            type="button"
            variant={showBuilder ? "secondary" : "outline"}
            onClick={() => setShowBuilder((v) => !v)}
            aria-expanded={showBuilder}
          >
            <SlidersHorizontal /> Edit report
          </Button>
          <Button type="button" onClick={save} disabled={busy || !dirty || !validation.success}>
            <Save /> Save
          </Button>
          {report && dirty && (
            <IconAction
              label="Discard changes"
              disabled={busy}
              onClick={() => {
                setName(report.name);
                setDefinition(report.definition);
              }}
            >
              <Undo2 />
            </IconAction>
          )}
          <IconAction label="Export CSV" onClick={exportCsv} disabled={busy || !result}>
            <FileDown />
          </IconAction>
          <IconAction
            label="Print or save as PDF"
            onClick={() => window.print()}
            disabled={!result}
          >
            <Printer />
          </IconAction>
          {report && (
            <>
              <IconAction
                label={pinned ? "Remove from dashboard" : "Add to dashboard"}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await setReportPinned(await getDb(), report.id, !pinned);
                    await onChanged();
                  })
                }
              >
                {pinned ? <PinOff /> : <Pin />}
              </IconAction>
              {pinned && (
                <>
                  <IconAction
                    label="Move earlier on dashboard"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await moveDashboardReport(await getDb(), report.id, -1);
                        await onChanged();
                      })
                    }
                  >
                    <ArrowUp />
                  </IconAction>
                  <IconAction
                    label="Move later on dashboard"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await moveDashboardReport(await getDb(), report.id, 1);
                        await onChanged();
                      })
                    }
                  >
                    <ArrowDown />
                  </IconAction>
                </>
              )}
              <IconAction
                label={dirty ? "Duplicate (save or discard changes first)" : "Duplicate"}
                disabled={busy || dirty}
                onClick={() =>
                  run(async () => {
                    await onSaved(await duplicateReport(await getDb(), report.id));
                  })
                }
              >
                <Copy />
              </IconAction>
              <IconAction
                label="Delete report"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(`Delete the report "${report.name}"?`)) return;
                  void run(async () => {
                    await deleteReport(await getDb(), report.id);
                    await onDeleted();
                  });
                }}
              >
                <Trash2 />
              </IconAction>
            </>
          )}
        </div>
      </div>

      <ErrorAlert message={error} />
      {notice && (
        <p className="text-muted-foreground text-sm print:hidden" role="status">
          {notice}
        </p>
      )}

      {showBuilder && (
        <Card className="print:hidden">
          <CardHeader>
            <CardTitle>Report settings</CardTitle>
            <CardDescription>Changes preview immediately. Save to keep them.</CardDescription>
          </CardHeader>
          <CardContent>
            <ReportBuilder
              value={definition}
              onChange={setDefinition}
              accounts={lookups.accounts}
              categories={lookups.categories}
              tags={lookups.tags}
              errors={errors}
            />
          </CardContent>
        </Card>
      )}

      <Card className="print:border-0 print:shadow-none">
        <CardContent className="pt-6 print:p-0">
          <ReportView definition={applied} title={name} tags={lookups.tags} onResult={setResult} />
        </CardContent>
      </Card>
    </>
  );
}
