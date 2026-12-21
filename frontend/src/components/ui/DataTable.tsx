import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  columnVisibilityFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Rows3, Rows4 } from "lucide-react";
import { cn } from "@/lib/utils";
import Button from "./Button";
import { Checkbox } from "./checkbox";
import { Skeleton } from "./skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

export type DataTableSortDir = "asc" | "desc";
export type DataTableSort = { sortBy: string; sortDir: DataTableSortDir };

export type DataTableColumn<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  accessor?: keyof T | ((row: T) => unknown);
  sortable?: boolean;
  sortKey?: string;
  align?: "left" | "center" | "right";
  hideOnMobile?: boolean;
  className?: string;
};

export type DataTableSelection<T> = {
  selected: ReadonlySet<number>;
  onToggle: (id: number) => void;
  getRowLabel: (row: T) => string;
};

type Density = "comfortable" | "compact";

export const TABLE_DENSITY_STORAGE_KEY = "rental-management:table-density";

function readDensity(storageKey: string): Density {
  try {
    return window.localStorage.getItem(storageKey) === "compact" ? "compact" : "comfortable";
  } catch {
    return "comfortable";
  }
}

type DataTableProps<T extends { id: number }> = {
  title?: ReactNode;
  description?: ReactNode;
  tableLabel: string;
  columns: DataTableColumn<T>[];
  data: T[];
  sort?: DataTableSort;
  onSortChange?: (next: DataTableSort) => void;
  selection?: DataTableSelection<T>;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  toolbar?: ReactNode;
  rowKey?: (row: T) => number;
  densityStorageKey?: string;
  skeletonRows?: number;
};

const SELECTION_COLUMN_ID = "__select";

const dataTableFeatures = tableFeatures({ columnVisibilityFeature });

function alignmentClass(align: DataTableColumn<unknown>["align"]): string | undefined {
  if (align === "right") return "text-right";
  if (align === "center") return "text-center";
  return undefined;
}

export default function DataTable<T extends { id: number }>({
  title,
  description,
  tableLabel,
  columns,
  data,
  sort,
  onSortChange,
  selection,
  isLoading = false,
  isError = false,
  errorMessage = "Failed to load data.",
  onRetry,
  emptyTitle = "No results",
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  toolbar,
  rowKey,
  densityStorageKey = TABLE_DENSITY_STORAGE_KEY,
  skeletonRows = 5,
}: DataTableProps<T>) {
  const [density, setDensity] = useState<Density>(() => readDensity(densityStorageKey));

  useEffect(() => {
    try {
      window.localStorage.setItem(densityStorageKey, density);
    } catch {
      // Storage may be unavailable in private browsing or tests; density still works in memory.
    }
  }, [density, densityStorageKey]);

  const columnStyles = useMemo(
    () => Object.fromEntries(columns.map((column) => [column.id, column])),
    [columns],
  );

  const tableColumns = useMemo<ColumnDef<typeof dataTableFeatures, T, unknown>[]>(() => {
    const nextColumns: ColumnDef<typeof dataTableFeatures, T, unknown>[] = [];

    if (selection) {
      nextColumns.push({
        id: SELECTION_COLUMN_ID,
        header: "Select",
      });
    }

    for (const column of columns) {
      nextColumns.push({
        id: column.id,
        header: column.header,
        accessorFn: column.accessor
          ? (row: T) =>
              typeof column.accessor === "function"
                ? column.accessor(row)
                : row[column.accessor as keyof T]
          : undefined,
      });
    }

    return nextColumns;
  }, [columns, selection]);

  const table = useTable({
    features: dataTableFeatures,
    data,
    columns: tableColumns,
    getRowId: (row) => String(rowKey ? rowKey(row) : row.id),
  });

  const leafColumns = table.getVisibleLeafColumns();
  const columnCount = leafColumns.length;

  return (
    <section className="panel min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="min-w-0 space-y-1">
          {title ? (
            <h2 className="text-sm font-semibold tracking-wide text-ink-soft">{title}</h2>
          ) : null}
          {description ? <p className="text-xs text-muted">{description}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isLoading ? (
            <span role="status" className="sr-only">
              Loading…
            </span>
          ) : null}
          {toolbar}
          <ToggleGroup
            type="single"
            value={density}
            onValueChange={(value) => {
              if (value === "comfortable" || value === "compact") setDensity(value);
            }}
            aria-label="Row density"
            className="shrink-0"
          >
            <ToggleGroupItem
              value="comfortable"
              aria-label="Comfortable density"
              title="Comfortable density"
            >
              <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Comfortable</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="compact" aria-label="Compact density" title="Compact density">
              <Rows4 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Compact</span>
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <Table aria-label={tableLabel} aria-busy={isLoading || undefined}>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id} className="hover:bg-transparent">
              {headerGroup.headers.map((header) => {
                const sourceColumn = columnStyles[header.column.id];
                const isSelectionColumn = header.column.id === SELECTION_COLUMN_ID;
                const align = sourceColumn?.align;
                const sortKey = sourceColumn?.sortKey ?? header.column.id;
                const sortable = Boolean(sourceColumn?.sortable && onSortChange);
                const isSorted = sortable && sort?.sortBy === sortKey;
                const sortDir = isSorted ? sort?.sortDir : undefined;
                const ariaSort = isSorted
                  ? sortDir === "asc"
                    ? "ascending"
                    : "descending"
                  : sortable
                    ? "none"
                    : undefined;

                const handleSort = () => {
                  if (!onSortChange) return;
                  const nextDir: DataTableSortDir = isSorted && sortDir === "asc" ? "desc" : "asc";
                  onSortChange({ sortBy: sortKey, sortDir: nextDir });
                };

                return (
                  <TableHead
                    key={header.id}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cn(
                      "bg-surface-muted/60",
                      sourceColumn?.hideOnMobile && "hidden md:table-cell",
                      alignmentClass(align),
                      isSelectionColumn && "w-10 px-3",
                    )}
                  >
                    {header.isPlaceholder ? null : isSelectionColumn ? (
                      <span className="sr-only">Select</span>
                    ) : sortable ? (
                      <button
                        type="button"
                        onClick={handleSort}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-sm transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none",
                          align === "right" && "justify-end",
                        )}
                      >
                        {sourceColumn?.header ?? String(header.column.columnDef.header ?? "")}
                        {sortDir === "asc" ? (
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : sortDir === "desc" ? (
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      (sourceColumn?.header ?? String(header.column.columnDef.header ?? ""))
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {isLoading ? (
            Array.from({ length: skeletonRows }, (_, rowIndex) => (
              <TableRow
                key={`skeleton-${rowIndex}`}
                data-testid="data-table-skeleton-row"
                className="hover:bg-transparent"
              >
                {leafColumns.map((column) => (
                  <TableCell
                    key={column.id}
                    className={cn(
                      columnStyles[column.id]?.hideOnMobile && "hidden md:table-cell",
                      column.id === SELECTION_COLUMN_ID && "w-10 px-3",
                    )}
                  >
                    <Skeleton className={cn("h-4", rowIndex % 2 === 0 ? "w-full" : "w-3/4")} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : isError ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columnCount} className="py-10">
                <div
                  role="alert"
                  className="flex flex-col items-center gap-3 text-center text-sm text-danger"
                >
                  <span>{errorMessage}</span>
                  {onRetry ? (
                    <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
                      Retry loading
                    </Button>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ) : table.getRowModel().rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columnCount} className="py-10">
                <div className="flex flex-col items-center gap-2 text-center">
                  <p className="text-sm font-medium text-ink">{emptyTitle}</p>
                  {emptyDescription ? (
                    <p className="max-w-sm text-sm text-muted">{emptyDescription}</p>
                  ) : null}
                  {emptyActionLabel && onEmptyAction ? (
                    <Button type="button" size="sm" className="mt-2" onClick={onEmptyAction}>
                      {emptyActionLabel}
                    </Button>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          ) : (
            table.getRowModel().rows.map((row) => {
              const isSelected = selection?.selected.has(row.original.id) ?? false;
              return (
                <TableRow key={row.id} data-state={isSelected ? "selected" : undefined}>
                  {row.getVisibleCells().map((cell) => {
                    const sourceColumn = columnStyles[cell.column.id];
                    const isSelectionColumn = cell.column.id === SELECTION_COLUMN_ID;
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          sourceColumn?.hideOnMobile && "hidden md:table-cell",
                          alignmentClass(sourceColumn?.align),
                          isSelectionColumn && "w-10 px-3",
                          sourceColumn?.className,
                          density === "compact" && "py-1.5 text-xs",
                        )}
                      >
                        {isSelectionColumn && selection ? (
                          <Checkbox
                            aria-label={selection.getRowLabel(row.original)}
                            checked={selection.selected.has(row.original.id)}
                            onCheckedChange={() => selection.onToggle(row.original.id)}
                          />
                        ) : sourceColumn ? (
                          sourceColumn.cell(row.original)
                        ) : null}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </section>
  );
}
