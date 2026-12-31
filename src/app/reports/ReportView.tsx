import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Tag } from "@/db/repositories/tags";
import type { ReportDefinition } from "@/reports/definition";
import { chartData, tableRows } from "@/reports/present";
import type { ReportResult } from "@/reports/query";
import { formatRange } from "@/reports/timeframe";
import { cn } from "@/lib/utils";
import { ErrorAlert } from "../components";
import { errorMessage } from "../formStyles";
import { drillDownFilters } from "./drillDown";
import { ReportChart, type ChartSelection } from "./ReportChart";
import { loadReport } from "./reportData";
import { ReportTable } from "./ReportTable";

/** Navigation state the Transactions page reads to apply drill-down filters. */
export interface DrillDownState {
  drillDown: ReturnType<typeof drillDownFilters> & { source: string };
}

export function ReportView({
  definition,
  title,
  tags,
  compact = false,
  reloadKey = 0,
  onResult,
}: {
  definition: ReportDefinition;
  /** Shown on the Transactions page after drilling down. */
  title: string;
  tags: Tag[];
  /** Dashboard widget: smaller chart and a short table. */
  compact?: boolean;
  reloadKey?: number;
  onResult?: (result: ReportResult | null) => void;
}) {
  const navigate = useNavigate();
  const [result, setResult] = useState<ReportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState<string | null>(null);
  const requestId = useRef(0);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  });
  const definitionKey = JSON.stringify(definition);

  useEffect(() => {
    const id = ++requestId.current;
    loadReport(JSON.parse(definitionKey) as ReportDefinition)
      .then((next) => {
        if (id !== requestId.current) return;
        setResult(next);
        setError(null);
        onResultRef.current?.(next);
      })
      .catch((err: unknown) => {
        if (id !== requestId.current) return;
        setError(errorMessage(err));
        onResultRef.current?.(null);
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [definitionKey, reloadKey]);

  const activeCurrency =
    result && currency && result.currencies.includes(currency)
      ? currency
      : (result?.currencies[0] ?? "INR");
  const chart = useMemo(
    () => (result ? chartData(result, activeCurrency) : null),
    [result, activeCurrency],
  );
  const rows = useMemo(
    () => (result ? tableRows(result, activeCurrency) : []),
    [result, activeCurrency],
  );

  const drill = (keys: (string | null | undefined)[], labels: (string | undefined)[]) => {
    if (!result) return;
    const drillDown = drillDownFilters(result.definition, result.range, keys, labels, tags);
    navigate("/transactions", {
      state: { drillDown: { ...drillDown, source: title } } satisfies DrillDownState,
    });
  };

  const onChartSelect = ({ pointIndex, series }: ChartSelection) => {
    const point = chart?.points[pointIndex];
    if (!point) return;
    drill([point.key, series?.groupKey], [point.label, series?.label]);
  };

  if (error) return <ErrorAlert message={error} />;
  if (!result || !chart) {
    return <p className="text-muted-foreground text-sm">{loading ? "Running report…" : ""}</p>;
  }
  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground py-8 text-center text-sm">
        No transactions match this report for {formatRange(result.range).toLowerCase()}.
      </p>
    );
  }

  return (
    <div className={cn("space-y-4", loading && "opacity-60")}>
      {result.currencies.length > 1 && (
        <label className="text-muted-foreground flex items-center gap-2 text-xs font-medium print:hidden">
          Currency
          <select
            className="bg-background rounded-md border px-2 py-1 text-sm"
            value={activeCurrency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {result.currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      )}
      {definition.chart !== "table" && (
        <ReportChart
          data={chart}
          chart={definition.chart}
          currency={activeCurrency}
          height={compact ? 240 : 340}
          onSelect={onChartSelect}
        />
      )}
      {(!compact || definition.chart === "table") && (
        <ReportTable
          definition={result.definition}
          rows={rows}
          currency={activeCurrency}
          compareLabel={result.compare ? formatRange(result.compare.range) : undefined}
          maxRows={compact ? 6 : undefined}
          onDrillDown={(row) => drill(row.keys, row.labels)}
        />
      )}
    </div>
  );
}
