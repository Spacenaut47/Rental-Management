import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { CalendarClock, ChevronDown, GripVertical, LoaderCircle, MapPin } from "lucide-react";
import { useAppDispatch } from "../../app/hooks";
import { toastAdded } from "../../features/toasts/toastSlice";
import { formatUtcDate } from "../../lib/dates";
import { getErrorMessage } from "../../lib/errors";
import { maintenancePriorityLabel, maintenanceStatusLabel } from "../../lib/labels";
import { cn } from "../../lib/utils";
import type { MaintenanceItem } from "../../services/endpoints/maintenanceApi";
import Button from "../ui/Button";
import FormSheet from "../ui/FormSheet";
import { Badge } from "../ui/badge";
import { Card, CardContent, CardHeader } from "../ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Skeleton } from "../ui/skeleton";

type BadgeVariant = "default" | "secondary" | "outline" | "success" | "warning" | "destructive";

/** Matches the backend MaintenanceStatus enum exactly. */
const STATUS_COLUMNS = [1, 2, 3, 4, 5] as const;

const statusVariants: Record<number, BadgeVariant> = {
  1: "default",
  2: "warning",
  3: "secondary",
  4: "success",
  5: "outline",
};

const priorityVariants: Record<number, BadgeVariant> = {
  1: "secondary",
  2: "outline",
  3: "warning",
  4: "destructive",
};

function priorityVariant(priority: number): BadgeVariant {
  return priorityVariants[priority] ?? "secondary";
}

function reportedAge(createdAtUtc: string): string {
  const created = Date.parse(createdAtUtc);
  if (!Number.isFinite(created)) return "";
  const days = Math.max(0, Math.floor((Date.now() - created) / 86_400_000));
  if (days === 0) return "today";
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

export type MaintenanceBoardProperty = { id: number; name: string };
export type MaintenanceBoardUnit = { id: number; unitNumber: string };

export type MaintenanceBoardProps = {
  items: MaintenanceItem[];
  properties: MaintenanceBoardProperty[];
  units: MaintenanceBoardUnit[];
  canUpdate: boolean;
  onStatusChange: (item: MaintenanceItem, status: number) => Promise<void>;
  onEdit?: (item: MaintenanceItem) => void;
  onDelete?: (item: MaintenanceItem) => void;
  onAdd?: () => void;
  /** Optional attachments section rendered inside the details sheet. */
  renderAttachments?: (item: MaintenanceItem) => ReactNode;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  errorMessage?: string;
  emptyDescription?: string;
};

type MoveOverride = { from: number; to: number };

function StatusMoveMenu({
  item,
  currentStatus,
  pending,
  sheet = false,
  onMove,
}: {
  item: MaintenanceItem;
  currentStatus: number;
  pending: boolean;
  sheet?: boolean;
  onMove: (item: MaintenanceItem, status: number) => void;
}) {
  const availableStatuses = STATUS_COLUMNS.filter((status) => status !== currentStatus);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={sheet ? "secondary" : "ghost"}
          size="sm"
          disabled={pending}
          aria-label={`Move to another status for request ${item.id}`}
          className={cn("h-7 gap-1 px-2 text-xs", sheet && "h-8")}
        >
          <span>Move to...</span>
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Move to...</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {availableStatuses.map((status) => (
          <DropdownMenuItem key={status} onSelect={() => onMove(item, status)}>
            Move to {maintenanceStatusLabel(status)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function MaintenanceBoard({
  items,
  properties,
  units,
  canUpdate,
  onStatusChange,
  onEdit,
  onDelete,
  onAdd,
  renderAttachments,
  isLoading = false,
  isError = false,
  onRetry,
  errorMessage = "Failed to load requests.",
  emptyDescription = "Add a maintenance request to get started.",
}: MaintenanceBoardProps) {
  const dispatch = useAppDispatch();
  const [optimisticMoves, setOptimisticMoves] = useState<Record<number, MoveOverride>>({});
  const pendingRef = useRef<Set<number>>(new Set());
  const [pendingIds, setPendingIds] = useState<Set<number>>(() => new Set());
  const [inspectingId, setInspectingId] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<number | null>(null);

  // Drop an optimistic override once the server list reports the target status
  // (or the request is gone). Adjusting state during render restarts this
  // render before the card is painted, so stale overrides can never resurrect
  // if the request is later edited back to its previous status.
  const staleOverrideIds = Object.entries(optimisticMoves)
    .filter(([rawId, move]) => {
      const item = items.find((entry) => entry.id === Number(rawId));
      return !item || item.status === move.to;
    })
    .map(([rawId]) => Number(rawId));
  if (staleOverrideIds.length > 0) {
    setOptimisticMoves((current) => {
      const next = { ...current };
      for (const id of staleOverrideIds) delete next[id];
      return next;
    });
  }

  const propertyName = (id: number) =>
    properties.find((property) => property.id === id)?.name ?? `Property #${id}`;
  const unitName = (id: number) => units.find((unit) => unit.id === id)?.unitNumber ?? `#${id}`;
  const locationLabel = (item: MaintenanceItem) =>
    [propertyName(item.propertyId), item.unitId != null ? `Unit ${unitName(item.unitId)}` : null]
      .filter(Boolean)
      .join(" · ");

  const statusFor = (item: MaintenanceItem) => {
    const move = optimisticMoves[item.id];
    if (!move) return item.status;
    return item.status === move.from ? move.to : item.status;
  };

  const moveItem = async (item: MaintenanceItem, status: number) => {
    if (!canUpdate || pendingRef.current.has(item.id) || status === statusFor(item)) return;

    setOptimisticMoves((current) => ({
      ...current,
      [item.id]: { from: item.status, to: status },
    }));
    pendingRef.current.add(item.id);
    setPendingIds(new Set(pendingRef.current));

    try {
      await onStatusChange(item, status);
      dispatch(toastAdded("Request status updated", "success"));
    } catch (err) {
      setOptimisticMoves((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      dispatch(toastAdded(getErrorMessage(err, "Failed to update request."), "error"));
    } finally {
      pendingRef.current.delete(item.id);
      setPendingIds(new Set(pendingRef.current));
    }
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>, item: MaintenanceItem) => {
    if (!canUpdate || pendingIds.has(item.id)) {
      event.preventDefault();
      return;
    }
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(item.id));
    }
    setDraggingId(item.id);
  };

  const handleDragOver = (event: DragEvent<HTMLElement>, status: number) => {
    if (!canUpdate) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    if (dragOverStatus !== status) setDragOverStatus(status);
  };

  const handleDrop = (event: DragEvent<HTMLElement>, status: number) => {
    if (!canUpdate) return;
    event.preventDefault();
    setDragOverStatus(null);
    const raw =
      event.dataTransfer?.getData("text/plain") || (draggingId !== null ? String(draggingId) : "");
    setDraggingId(null);
    const itemId = Number(raw);
    if (!Number.isInteger(itemId)) return;
    const item = items.find((entry) => entry.id === itemId);
    if (item) void moveItem(item, status);
  };

  const inspected =
    inspectingId === null ? null : (items.find((item) => item.id === inspectingId) ?? null);
  const inspectedStatus = inspected ? statusFor(inspected) : null;
  const inspectedMovePending =
    inspected !== null &&
    (pendingIds.has(inspected.id) || optimisticMoves[inspected.id] !== undefined);

  const columns = STATUS_COLUMNS.map((status) => ({
    status,
    label: maintenanceStatusLabel(status),
    variant: statusVariants[status] ?? "secondary",
    columnItems: items.filter((item) => statusFor(item) === status),
  }));

  return (
    <>
      <section
        aria-label="Maintenance board"
        aria-busy={isLoading || undefined}
        className="w-full min-w-0 max-w-full"
      >
        {isLoading && items.length === 0 ? (
          <span role="status" className="sr-only">
            Loading maintenance requests.
          </span>
        ) : null}

        {isError ? (
          <div
            role="alert"
            className="panel flex flex-col items-center gap-3 px-5 py-10 text-center text-sm text-danger"
          >
            <span>{errorMessage}</span>
            {onRetry ? (
              <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
                Retry loading
              </Button>
            ) : null}
          </div>
        ) : isLoading && items.length === 0 ? (
          <div
            data-testid="maintenance-board-skeleton"
            className="flex min-w-0 flex-col gap-3 md:flex-row md:overflow-x-auto md:pb-3"
          >
            {STATUS_COLUMNS.slice(0, 3).map((status) => (
              <div
                key={status}
                className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface-muted/50 p-3 md:w-80 md:shrink-0"
              >
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-24 w-full rounded-xl" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {items.length === 0 ? (
              <div className="mb-4 flex flex-col items-start gap-2 rounded-card border border-dashed border-line bg-surface px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-ink">No maintenance requests found</p>
                  <p className="text-sm text-muted">{emptyDescription}</p>
                </div>
                {onAdd ? (
                  <Button type="button" size="sm" onClick={onAdd}>
                    Add your first request
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="flex min-w-0 max-w-full flex-col gap-3 md:snap-x md:snap-mandatory md:flex-row md:overflow-x-auto md:overscroll-x-contain md:pb-3">
              {columns.map(({ status, columnItems, label, variant }) => (
                <section
                  key={status}
                  aria-label={`${label} column`}
                  data-status={status}
                  onDragOver={(event) => handleDragOver(event, status)}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                      setDragOverStatus(null);
                    }
                  }}
                  onDrop={(event) => handleDrop(event, status)}
                  className={cn(
                    "flex w-full min-w-0 flex-col rounded-card border border-line bg-surface-muted/50 transition-colors md:w-80 md:shrink-0 md:snap-start",
                    dragOverStatus === status &&
                      canUpdate &&
                      "border-brand ring-2 ring-brand/30 ring-offset-2 ring-offset-canvas",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-3">
                    <h2 className="text-sm font-semibold tracking-wide text-ink-soft">{label}</h2>
                    <Badge variant={variant}>{columnItems.length}</Badge>
                  </div>
                  <div className="flex min-h-[8rem] flex-1 flex-col gap-3 p-3">
                    {columnItems.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
                        No requests
                      </p>
                    ) : (
                      columnItems.map((item) => {
                        const displayStatus = statusFor(item);
                        const pending = pendingIds.has(item.id);
                        const age = reportedAge(item.createdAtUtc);
                        const priorityLabel = maintenancePriorityLabel(item.priority);
                        const title = item.title || "(no title)";
                        return (
                          <Card
                            key={item.id}
                            role="article"
                            aria-label={`Request #${item.id}: ${title}`}
                            aria-busy={pending || undefined}
                            data-request-id={item.id}
                            data-status={displayStatus}
                            draggable={canUpdate && !pending}
                            onDragStart={(event) => handleDragStart(event, item)}
                            onDragEnd={() => {
                              setDraggingId(null);
                              setDragOverStatus(null);
                            }}
                            // The explicit Inspect button below is the keyboard path; clicking
                            // anywhere else on the card body also opens the details sheet.
                            // Menu selections portal outside this DOM subtree but still bubble
                            // through React, so ignore clicks that did not originate inside the card.
                            onClick={(event) => {
                              if (
                                !event.currentTarget.contains(event.target as Node) ||
                                (event.target as HTMLElement).closest("button")
                              ) {
                                return;
                              }
                              setInspectingId(item.id);
                            }}
                            className={cn(
                              "rounded-xl border-line bg-card transition-shadow hover:shadow-card",
                              canUpdate && !pending && "cursor-grab active:cursor-grabbing",
                              draggingId === item.id && "opacity-50",
                              pending && "opacity-70",
                            )}
                          >
                            <CardHeader className="gap-2 p-3 pb-2">
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  aria-label={`Inspect request ${item.id}: ${title}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setInspectingId(item.id);
                                  }}
                                  className="min-w-0 rounded-sm text-left font-medium break-words text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
                                >
                                  <span className="mr-1 font-mono text-xs text-muted">
                                    #{item.id}
                                  </span>
                                  {title}
                                </button>
                                {canUpdate ? (
                                  <GripVertical
                                    className="mt-0.5 h-4 w-4 shrink-0 text-muted-soft"
                                    aria-hidden="true"
                                  />
                                ) : null}
                              </div>
                              <Badge
                                variant="outline"
                                className="max-w-full justify-start gap-1 rounded-md bg-surface-muted/60 px-2 py-0.5 font-normal whitespace-normal"
                              >
                                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="break-words">{locationLabel(item)}</span>
                              </Badge>
                            </CardHeader>
                            <CardContent className="flex flex-col gap-2 p-3 pt-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant={priorityVariant(item.priority)}
                                  aria-label={`Priority: ${priorityLabel}`}
                                >
                                  {priorityLabel}
                                </Badge>
                                <span className="inline-flex flex-wrap items-center gap-1 text-xs text-muted">
                                  <CalendarClock
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {formatUtcDate(item.createdAtUtc, "unknown date")}
                                    {age ? ` · ${age}` : ""}
                                  </span>
                                </span>
                              </div>
                              {canUpdate || pending ? (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  {pending ? (
                                    <span
                                      role="status"
                                      className="inline-flex items-center gap-1 text-xs text-muted"
                                    >
                                      <LoaderCircle
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                      />
                                      Updating...
                                    </span>
                                  ) : (
                                    <span />
                                  )}
                                  {canUpdate ? (
                                    <StatusMoveMenu
                                      item={item}
                                      currentStatus={displayStatus}
                                      pending={pending}
                                      onMove={(target, status) => void moveItem(target, status)}
                                    />
                                  ) : null}
                                </div>
                              ) : null}
                            </CardContent>
                          </Card>
                        );
                      })
                    )}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </section>

      <FormSheet
        open={inspected !== null}
        title={
          inspected
            ? `Request #${inspected.id} — ${inspected.title || "(no title)"}`
            : "Maintenance request"
        }
        description="Maintenance request details"
        onClose={() => setInspectingId(null)}
      >
        {inspected && inspectedStatus !== null ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusVariants[inspectedStatus] ?? "secondary"}>
                {maintenanceStatusLabel(inspectedStatus)}
              </Badge>
              <Badge
                variant={priorityVariant(inspected.priority)}
                aria-label={`Priority: ${maintenancePriorityLabel(inspected.priority)}`}
              >
                {maintenancePriorityLabel(inspected.priority)}
              </Badge>
              <span className="text-xs text-muted">
                Reported {formatUtcDate(inspected.createdAtUtc, "unknown date")}
              </span>
            </div>

            <div>
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
                Description
              </h3>
              <p className="mt-1 rounded-lg border border-line bg-surface-muted/50 p-3 text-sm break-words whitespace-pre-wrap text-ink">
                {inspected.description?.trim() || "No description provided."}
              </p>
            </div>

            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Property
                </dt>
                <dd className="mt-1 text-sm text-ink">{propertyName(inspected.propertyId)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-muted uppercase">Unit</dt>
                <dd className="mt-1 text-sm text-ink">
                  {inspected.unitId != null ? `Unit ${unitName(inspected.unitId)}` : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Priority
                </dt>
                <dd className="mt-1 text-sm text-ink">
                  {maintenancePriorityLabel(inspected.priority)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-muted uppercase">Status</dt>
                <dd className="mt-1 text-sm text-ink">{maintenanceStatusLabel(inspectedStatus)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Reported
                </dt>
                <dd className="mt-1 text-sm text-ink">
                  {formatUtcDate(inspected.createdAtUtc, "unknown date")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Last updated
                </dt>
                <dd className="mt-1 text-sm text-ink">
                  {inspected.updatedAtUtc ? formatUtcDate(inspected.updatedAtUtc) : "—"}
                </dd>
              </div>
            </dl>

            {renderAttachments ? (
              <div className="border-t border-line pt-4">{renderAttachments(inspected)}</div>
            ) : null}

            {canUpdate || onDelete || onEdit ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                {canUpdate ? (
                  <StatusMoveMenu
                    item={inspected}
                    currentStatus={inspectedStatus}
                    pending={pendingIds.has(inspected.id)}
                    sheet
                    onMove={(target, status) => void moveItem(target, status)}
                  />
                ) : null}
                {onEdit ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={
                      canUpdate
                        ? `Edit request ${inspected.id}`
                        : `View photos for request ${inspected.id}`
                    }
                    disabled={inspectedMovePending}
                    onClick={() => {
                      if (inspectedMovePending) return;
                      const target = { ...inspected, status: inspectedStatus };
                      setInspectingId(null);
                      onEdit(target);
                    }}
                  >
                    {canUpdate ? "Edit request" : "Photos"}
                  </Button>
                ) : null}
                {onDelete ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete request ${inspected.id}`}
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => {
                      const target = inspected;
                      setInspectingId(null);
                      onDelete(target);
                    }}
                  >
                    Delete request
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </FormSheet>
    </>
  );
}

export { MaintenanceBoard };
