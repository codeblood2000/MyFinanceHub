import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type RowSelectionState,
  type SortFn,
  type Updater,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowRight, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Category } from "@/db/repositories/categories";
import type { Tag } from "@/db/repositories/tags";
import type { Transaction } from "@/db/repositories/transactions";
import { formatMoney, toDecimalString } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CategoryIcon, IconAction } from "./components";
import type { InlineField } from "./transactionForm";

/** Pre-computed display values for one transaction (keeps accessors and sorting simple). */
export interface TransactionRowView {
  txn: Transaction;
  description: string;
  category: Category | null;
  categoryLabel: string;
  accountLabel: string;
  /** True when the transfer moves money into the account the balance column is shown for. */
  incoming: boolean;
  tags: Tag[];
  /** Negative for money going out, positive for money coming in (transfers: per `incoming`). */
  signedAmount: number;
  currency: string;
  balance: number | null;
}

interface TableContextValue {
  categories: Category[];
  categoriesById: Map<number, Category>;
  editing: { id: number; field: InlineField } | null;
  startEditing: (id: number, field: InlineField) => void;
  stopEditing: () => void;
  /** Resolves false when saving failed (the error is shown by the page). */
  save: (txn: Transaction, field: InlineField, value: string) => Promise<boolean>;
  onEdit: (txn: Transaction) => void;
  onDelete: (txn: Transaction) => void;
}

const TableContext = createContext<TableContextValue | null>(null);
const useTableContext = () => useContext(TableContext)!;

const features = tableFeatures({
  rowSortingFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
});
type Features = typeof features;

const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
const sortByDate: SortFn<Features, TransactionRowView> = (a, b) =>
  compare(a.original.txn.date, b.original.txn.date) ||
  compare(a.original.txn.id, b.original.txn.id);
const sortByText =
  (key: "description" | "categoryLabel" | "accountLabel"): SortFn<Features, TransactionRowView> =>
  (a, b) =>
    a.original[key].localeCompare(b.original[key], undefined, { sensitivity: "base" }) ||
    sortByDate(a, b, "date");

const helper = createColumnHelper<Features, TransactionRowView>();

function SortHeader({ label, align }: { label: string; align?: "right" }) {
  return <span className={cn(align === "right" && "ml-auto")}>{label}</span>;
}

function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label="Select all transactions"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

/** Text that turns into an input on double-click, Enter or F2. */
function EditableText({
  row,
  field,
  initial,
  type = "text",
  className,
  children,
}: {
  row: TransactionRowView;
  field: InlineField;
  initial: string;
  type?: "text" | "date";
  className?: string;
  children: ReactNode;
}) {
  const ctx = useTableContext();
  const isEditing = ctx.editing?.id === row.txn.id && ctx.editing.field === field;
  const [draft, setDraft] = useState(initial);
  const done = useRef(false);

  if (isEditing) {
    const commit = () => {
      if (done.current) return;
      done.current = true;
      if (draft === initial) ctx.stopEditing();
      else
        void ctx.save(row.txn, field, draft).then((ok) => {
          if (!ok) done.current = false;
        });
    };
    return (
      <input
        autoFocus
        type={type}
        aria-label={`Edit ${field}`}
        inputMode={field === "amount" ? "decimal" : undefined}
        className={cn(
          "bg-background w-full rounded border px-1.5 py-0.5 text-sm",
          field === "amount" && "text-right tabular-nums",
        )}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            done.current = true;
            ctx.stopEditing();
          }
        }}
      />
    );
  }

  const begin = () => {
    done.current = false;
    setDraft(initial);
    ctx.startEditing(row.txn.id, field);
  };
  return (
    <span
      role="button"
      tabIndex={0}
      title="Double-click or press Enter to edit"
      className={cn("hover:bg-muted/60 -mx-1 cursor-text truncate rounded px-1", className)}
      onDoubleClick={begin}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === "F2") {
          e.preventDefault();
          begin();
        }
      }}
    >
      {children}
    </span>
  );
}

function CategoryCell({ row }: { row: TransactionRowView }) {
  const ctx = useTableContext();
  const { txn } = row;
  if (txn.type === "transfer") return <span className="text-muted-foreground">—</span>;
  const isEditing = ctx.editing?.id === txn.id && ctx.editing.field === "category";
  if (isEditing) {
    const options = ctx.categories
      .filter((c) => c.kind === txn.type && (!c.isArchived || c.id === txn.categoryId))
      .map((c) => {
        const parent = c.parentId === null ? undefined : ctx.categoriesById.get(c.parentId);
        return { id: c.id, label: parent ? `${parent.name} › ${c.name}` : c.name };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
    return (
      <select
        autoFocus
        aria-label="Edit category"
        className="bg-background w-full rounded border px-1 py-0.5 text-sm"
        defaultValue={txn.categoryId ?? ""}
        onChange={(e) => void ctx.save(txn, "category", e.target.value)}
        onBlur={ctx.stopEditing}
        onKeyDown={(e) => e.key === "Escape" && ctx.stopEditing()}
      >
        <option value="">Uncategorised</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <EditableText row={row} field="category" initial={String(txn.categoryId ?? "")}>
      <span className="inline-flex items-center gap-1.5">
        {row.category && <CategoryIcon icon={row.category.icon} color={row.category.color} />}
        {row.categoryLabel || <span className="text-muted-foreground italic">Uncategorised</span>}
      </span>
    </EditableText>
  );
}

function RowActions({ txn }: { txn: Transaction }) {
  const ctx = useTableContext();
  return (
    <div className="flex justify-end">
      <IconAction label="Edit in form" onClick={() => ctx.onEdit(txn)}>
        <Pencil />
      </IconAction>
      <IconAction label="Delete transaction" onClick={() => ctx.onDelete(txn)}>
        <Trash2 />
      </IconAction>
    </div>
  );
}

const formatSigned = (row: TransactionRowView) => {
  const text = formatMoney(Math.abs(row.signedAmount), row.currency);
  if (row.txn.type === "transfer" && row.balance === null) return text;
  return row.signedAmount < 0 ? `−${text}` : `+${text}`;
};

const baseColumns = [
  helper.display({
    id: "select",
    header: ({ table }) => (
      <SelectAllCheckbox
        checked={table.getIsAllRowsSelected()}
        indeterminate={table.getIsSomeRowsSelected()}
        onChange={(checked) => table.toggleAllRowsSelected(checked)}
      />
    ),
    cell: ({ row }) => (
      <input
        type="checkbox"
        aria-label="Select transaction"
        checked={row.getIsSelected()}
        onChange={row.getToggleSelectedHandler()}
      />
    ),
    enableSorting: false,
  }),
  helper.accessor((r) => r.txn.date, {
    id: "date",
    header: () => <SortHeader label="Date" />,
    sortFn: sortByDate,
    cell: ({ row }) => (
      <EditableText
        row={row.original}
        field="date"
        type="date"
        initial={row.original.txn.date}
        className="tabular-nums"
      >
        {row.original.txn.date}
      </EditableText>
    ),
  }),
  helper.accessor("description", {
    header: () => <SortHeader label="Description" />,
    sortFn: sortByText("description"),
    cell: ({ row }) => {
      const { txn } = row.original;
      return (
        <div className="flex min-w-0 flex-col">
          {txn.type === "transfer" ? (
            <span className="truncate font-medium">Transfer</span>
          ) : (
            <EditableText
              row={row.original}
              field="payee"
              initial={txn.payee ?? ""}
              className="font-medium"
            >
              {txn.payee || (
                <span className="text-muted-foreground font-normal italic">No payee</span>
              )}
            </EditableText>
          )}
          <EditableText
            row={row.original}
            field="note"
            initial={txn.note ?? ""}
            className="text-muted-foreground text-xs"
          >
            {txn.note || <span className="opacity-60">Add note…</span>}
          </EditableText>
        </div>
      );
    },
  }),
  helper.accessor("categoryLabel", {
    header: () => <SortHeader label="Category" />,
    sortFn: sortByText("categoryLabel"),
    cell: ({ row }) => <CategoryCell row={row.original} />,
  }),
  helper.accessor("accountLabel", {
    header: () => <SortHeader label="Account" />,
    sortFn: sortByText("accountLabel"),
    cell: ({ row }) => {
      const [from, to] = row.original.accountLabel.split(" → ");
      return (
        <span className="flex min-w-0 items-center gap-1 truncate">
          {from}
          {to && (
            <>
              <ArrowRight className="size-3 shrink-0" />
              {to}
            </>
          )}
        </span>
      );
    },
  }),
  helper.display({
    id: "tags",
    header: () => <span>Tags</span>,
    cell: ({ row }) => (
      <div className="flex min-w-0 flex-wrap gap-1 overflow-hidden">
        {row.original.tags.map((tag) => (
          <Badge key={tag.id} variant="secondary">
            #{tag.name}
          </Badge>
        ))}
      </div>
    ),
    enableSorting: false,
  }),
  helper.accessor("signedAmount", {
    header: () => <SortHeader label="Amount" align="right" />,
    cell: ({ row }) => (
      <EditableText
        row={row.original}
        field="amount"
        initial={toDecimalString(row.original.txn.amount, row.original.currency)}
        className={cn(
          "block text-right font-medium tabular-nums",
          row.original.signedAmount > 0 &&
            row.original.txn.type !== "transfer" &&
            "text-green-600 dark:text-green-400",
        )}
      >
        {formatSigned(row.original)}
      </EditableText>
    ),
  }),
];

const balanceColumn = helper.accessor((r) => r.balance ?? 0, {
  id: "balance",
  header: () => <SortHeader label="Balance" align="right" />,
  sortFn: sortByDate,
  cell: ({ row }) =>
    row.original.balance === null ? null : (
      <span className="block text-right tabular-nums">
        {formatMoney(row.original.balance, row.original.currency)}
      </span>
    ),
});

const actionsColumn = helper.display({
  id: "actions",
  header: () => <span className="sr-only">Actions</span>,
  cell: ({ row }) => <RowActions txn={row.original.txn} />,
  enableSorting: false,
});

const COLUMNS = helper.columns([...baseColumns, actionsColumn]);
const COLUMNS_WITH_BALANCE = helper.columns([...baseColumns, balanceColumn, actionsColumn]);

const TEMPLATE =
  "36px 112px minmax(160px,2fr) minmax(130px,1.3fr) minmax(110px,1fr) minmax(90px,1fr) 136px";
const ROW_HEIGHT = 52;

export function TransactionTable({
  rows,
  showBalance,
  rowSelection,
  onRowSelectionChange,
  categories,
  categoriesById,
  onSave,
  onEdit,
  onDelete,
}: {
  rows: TransactionRowView[];
  showBalance: boolean;
  rowSelection: RowSelectionState;
  onRowSelectionChange: (updater: Updater<RowSelectionState>) => void;
  categories: Category[];
  categoriesById: Map<number, Category>;
  onSave: (txn: Transaction, field: InlineField, value: string) => Promise<boolean>;
  onEdit: (txn: Transaction) => void;
  onDelete: (txn: Transaction) => void;
}) {
  const [editing, setEditing] = useState<TableContextValue["editing"]>(null);
  const table = useTable({
    features,
    columns: showBalance ? COLUMNS_WITH_BALANCE : COLUMNS,
    data: rows,
    getRowId: (row) => String(row.txn.id),
    initialState: { sorting: [{ id: "date", desc: true }] },
    enableSortingRemoval: false,
    state: { rowSelection },
    onRowSelectionChange,
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRows = table.getRowModel().rows;
  // The React Compiler isn't used here, so its memoization warning doesn't apply.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => tableRows[index].id,
    overscan: 10,
  });

  const template = `${TEMPLATE}${showBalance ? " 136px" : ""} 80px`;
  const context: TableContextValue = {
    categories,
    categoriesById,
    editing,
    startEditing: (id, field) => setEditing({ id, field }),
    stopEditing: () => setEditing(null),
    save: async (txn, field, value) => {
      const ok = await onSave(txn, field, value);
      if (ok) setEditing(null);
      return ok;
    },
    onEdit,
    onDelete,
  };

  return (
    <TableContext.Provider value={context}>
      <div
        ref={scrollRef}
        role="table"
        aria-rowcount={tableRows.length}
        className="relative h-[65vh] min-h-80 overflow-auto rounded-md border"
      >
        <div className="min-w-[960px]">
          {table.getHeaderGroups().map((group) => (
            <div
              key={group.id}
              role="row"
              className="bg-muted/80 text-muted-foreground sticky top-0 z-10 grid items-center gap-3 border-b px-3 py-2 text-xs font-medium backdrop-blur"
              style={{ gridTemplateColumns: template }}
            >
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const canSort = header.column.getCanSort();
                return (
                  <div
                    key={header.id}
                    role="columnheader"
                    aria-sort={
                      sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined
                    }
                  >
                    {canSort ? (
                      <button
                        type="button"
                        className="hover:text-foreground flex w-full items-center gap-1"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <table.FlexRender header={header} />
                        {sorted === "asc" && <ArrowUp className="size-3" />}
                        {sorted === "desc" && <ArrowDown className="size-3" />}
                      </button>
                    ) : (
                      <table.FlexRender header={header} />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          <div role="rowgroup" className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
              const row = tableRows[item.index];
              return (
                <div
                  key={row.id}
                  role="row"
                  aria-rowindex={item.index + 1}
                  aria-selected={row.getIsSelected()}
                  className={cn(
                    "hover:bg-muted/40 absolute inset-x-0 grid items-center gap-3 border-b px-3 text-sm",
                    row.getIsSelected() && "bg-muted/60",
                  )}
                  style={{
                    gridTemplateColumns: template,
                    height: ROW_HEIGHT,
                    transform: `translateY(${item.start}px)`,
                  }}
                >
                  {row.getAllCells().map((cell) => (
                    <div key={cell.id} role="cell" className="min-w-0">
                      <table.FlexRender cell={cell} />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          {tableRows.length === 0 && (
            <p className="text-muted-foreground py-10 text-center text-sm">
              No transactions match these filters.
            </p>
          )}
        </div>
      </div>
    </TableContext.Provider>
  );
}
