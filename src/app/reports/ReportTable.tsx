import { ArrowUpRight } from "lucide-react";
import { DIMENSIONS, labelOf, type ReportDefinition } from "@/reports/definition";
import { percentChange, type TableRow } from "@/reports/present";
import { cn } from "@/lib/utils";
import { IconAction } from "../components";
import { formatPercent, money } from "./reportFormat";

const cell = "px-3 py-2 text-left whitespace-nowrap";
const numeric = "px-3 py-2 text-right tabular-nums whitespace-nowrap";

export function ReportTable({
  definition,
  rows,
  currency,
  compareLabel,
  maxRows,
  onDrillDown,
}: {
  definition: ReportDefinition;
  rows: TableRow[];
  currency: string;
  compareLabel?: string;
  /** Show only the first rows (dashboard widgets). */
  maxRows?: number;
  onDrillDown?: (row: TableRow) => void;
}) {
  const comparing = rows.some((row) => row.previous !== null);
  // Rows can't be summed when a transaction appears under several tags, or when income and
  // expenses are listed side by side.
  const overlapping = definition.groupBy.includes("tag");
  const mixedTypes = definition.groupBy.includes("type") && definition.types.length > 1;
  const additive = !overlapping && !mixedTypes;
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const previousTotal = rows.reduce((sum, row) => sum + (row.previous ?? 0), 0);
  const visible = maxRows === undefined ? rows : rows.slice(0, maxRows);

  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-muted-foreground text-xs">
          <tr>
            {definition.groupBy.map((dim) => (
              <th key={dim} scope="col" className={cn(cell, "font-medium")}>
                {labelOf(DIMENSIONS, dim)}
              </th>
            ))}
            <th scope="col" className={cn(numeric, "font-medium")}>
              Amount
            </th>
            {comparing ? (
              <>
                <th scope="col" className={cn(numeric, "font-medium")}>
                  {compareLabel ?? "Previous"}
                </th>
                <th scope="col" className={cn(numeric, "font-medium")}>
                  Change
                </th>
              </>
            ) : (
              additive && (
                <th scope="col" className={cn(numeric, "font-medium")}>
                  Share
                </th>
              )
            )}
            <th scope="col" className={cn(numeric, "font-medium")}>
              Transactions
            </th>
            {onDrillDown && (
              <th scope="col" className="w-10 print:hidden">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={JSON.stringify(row.keys)} className="hover:bg-muted/30 border-t">
              {row.labels.map((label, i) => (
                <td key={i} className={cell}>
                  {label}
                </td>
              ))}
              <td className={numeric}>{money(row.amount, currency)}</td>
              {comparing ? (
                <>
                  <td className={cn(numeric, "text-muted-foreground")}>
                    {money(row.previous ?? 0, currency)}
                  </td>
                  <td className={numeric}>
                    {formatPercent(percentChange(row.amount, row.previous))}
                  </td>
                </>
              ) : (
                additive && (
                  <td className={cn(numeric, "text-muted-foreground")}>
                    {total ? `${((row.amount / total) * 100).toFixed(1)}%` : "—"}
                  </td>
                )
              )}
              <td className={cn(numeric, "text-muted-foreground")}>{row.count}</td>
              {onDrillDown && (
                <td className="px-1 print:hidden">
                  <IconAction label="Show transactions" onClick={() => onDrillDown(row)}>
                    <ArrowUpRight />
                  </IconAction>
                </td>
              )}
            </tr>
          ))}
          {visible.length < rows.length && (
            <tr className="border-t">
              <td
                colSpan={definition.groupBy.length + 4}
                className="text-muted-foreground px-3 py-2 text-xs"
              >
                and {rows.length - visible.length} more…
              </td>
            </tr>
          )}
        </tbody>
        {rows.length > 1 && additive && (
          <tfoot className="border-t font-medium">
            <tr>
              <td className={cell} colSpan={definition.groupBy.length}>
                Total
              </td>
              <td className={numeric}>{money(total, currency)}</td>
              {comparing ? (
                <>
                  <td className={numeric}>{money(previousTotal, currency)}</td>
                  <td className={numeric}>{formatPercent(percentChange(total, previousTotal))}</td>
                </>
              ) : (
                <td className={numeric}>100%</td>
              )}
              <td className={numeric}>{rows.reduce((sum, row) => sum + row.count, 0)}</td>
              {onDrillDown && <td className="print:hidden" />}
            </tr>
          </tfoot>
        )}
      </table>
      {overlapping && (
        <p className="text-muted-foreground border-t px-3 py-2 text-xs">
          Transactions with several tags are counted under each tag, so rows don't add up to a
          total.
        </p>
      )}
    </div>
  );
}
