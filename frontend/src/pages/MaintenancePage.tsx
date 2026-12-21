import { useCallback, useState } from "react";
import { LayoutGrid, List as ListIcon } from "lucide-react";
import {
  useListMaintenanceQuery,
  useGetMaintenanceQuery,
  useCreateMaintenanceMutation,
  useUpdateMaintenanceMutation,
  useDeleteMaintenanceMutation,
  useListMaintenanceAttachmentsQuery,
  useUploadMaintenanceAttachmentMutation,
  useDeleteMaintenanceAttachmentMutation,
} from "../services/endpoints/maintenanceApi";
import type {
  MaintenanceCreate,
  MaintenanceItem,
  MaintenanceUpdate,
} from "../services/endpoints/maintenanceApi";
import { useListPropertiesQuery } from "../services/endpoints/propertiesApi";
import { useListUnitsQuery } from "../services/endpoints/unitsApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar, { FilterSelect, type ActiveFilterChip } from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import MaintenanceBoard from "../components/maintenance/MaintenanceBoard";
import MaintenanceAttachments from "../components/maintenance/MaintenanceAttachments";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import RoleGate from "../features/auth/RoleGate";
import { Badge } from "../components/ui/badge";
import { getErrorMessage } from "../lib/errors";
import { runBulkDelete } from "../lib/bulk";
import {
  maintenancePriorityLabel,
  maintenancePriorityLabels,
  maintenanceStatusLabel,
  maintenanceStatusLabels,
} from "../lib/labels";
import { useDismissedIds } from "../hooks/useDismissedIds";
import useDownloadCsv from "../hooks/useDownloadCsv";
import useAuthHttp from "../hooks/useAuthHttp";
import { useEditParam } from "../hooks/useEditParam";
import { useDeepLinkEditor } from "../hooks/useDeepLinkEditor";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";

type MaintenanceFilters = { propertyId?: number; unitId?: number };
type FormState = MaintenanceCreate & { status?: number };

const emptyForm: FormState = { propertyId: 0, title: "", description: "", priority: 2 };

const defaultSort = { sortBy: "createdAtUtc", sortDir: "desc" } as const;
const pageSize = 20;
const defaultEntityFilters: MaintenanceFilters = { propertyId: undefined, unitId: undefined };
const MAINTENANCE_VIEW_STORAGE_KEY = "rm_maintenance_view";

type MaintenanceView = "list" | "board";

function readMaintenanceView(): MaintenanceView {
  try {
    return window.localStorage.getItem(MAINTENANCE_VIEW_STORAGE_KEY) === "board" ? "board" : "list";
  } catch {
    return "list";
  }
}

function MaintenanceFields({
  form,
  setForm,
  properties,
  units,
  editing,
}: {
  form: FormState;
  setForm: (next: FormState) => void;
  properties: Array<{ id: number; name: string }>;
  units: Array<{ id: number; unitNumber: string; propertyId: number }>;
  editing: boolean;
}) {
  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm({ ...form, [key]: value });
  const unitsForProperty = units.filter((unit) => unit.propertyId === form.propertyId);

  return (
    <>
      {!editing && (
        <div className="mb-4 rounded-md border border-line bg-surface-muted p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="field">
              <label htmlFor="mnt-prop-select" className="field-label">
                Property
              </label>
              <select
                id="mnt-prop-select"
                className="field-input"
                value={form.propertyId || properties[0]?.id || 0}
                onChange={(event) =>
                  setForm({ ...form, propertyId: Number(event.target.value), unitId: undefined })
                }
              >
                {properties.map((property) => (
                  <option key={property.id} value={property.id}>
                    #{property.id} — {property.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="mnt-unit-select" className="field-label">
                Unit (by Property)
              </label>
              <select
                id="mnt-unit-select"
                className="field-input"
                value={form.unitId ?? ""}
                onChange={(event) =>
                  update("unitId", event.target.value ? Number(event.target.value) : undefined)
                }
              >
                <option value="">— none —</option>
                {unitsForProperty.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    #{unit.id} — {unit.unitNumber}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="field">
          <label htmlFor="mnt-title" className="field-label">
            Title
          </label>
          <input
            id="mnt-title"
            className="field-input"
            placeholder="Short summary"
            value={form.title}
            onChange={(event) => update("title", event.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="mnt-priority" className="field-label">
            Priority
          </label>
          <select
            id="mnt-priority"
            className="field-input"
            value={form.priority}
            onChange={(event) => update("priority", Number(event.target.value))}
          >
            {Object.entries(maintenancePriorityLabels).map(([value, label]) => (
              <option key={value} value={Number(value)}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {editing && (
          <div className="field">
            <label htmlFor="mnt-status" className="field-label">
              Status
            </label>
            <select
              id="mnt-status"
              className="field-input"
              value={form.status ?? 1}
              onChange={(event) => update("status", Number(event.target.value))}
            >
              {Object.entries(maintenanceStatusLabels).map(([value, label]) => (
                <option key={value} value={Number(value)}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field sm:col-span-2">
          <label htmlFor="mnt-desc" className="field-label">
            Description
          </label>
          <textarea
            id="mnt-desc"
            className="field-input"
            placeholder="Details..."
            value={form.description ?? ""}
            onChange={(event) => update("description", event.target.value)}
          />
        </div>
      </div>
    </>
  );
}

function BoardItemAttachments({ requestId }: { requestId: number }) {
  const http = useAuthHttp();
  const { currentData, isError } = useListMaintenanceAttachmentsQuery(requestId);
  const attachments = currentData ?? [];
  const isLoading = currentData === undefined && !isError;

  const loadPreview = useCallback(
    async (attachmentId: number) => {
      const response = await http<Blob>({
        url: `/maintenance/${requestId}/attachments/${attachmentId}`,
        responseType: "blob",
      });
      return response.data;
    },
    [http, requestId],
  );

  return (
    <MaintenanceAttachments
      attachments={attachments}
      loadPreview={loadPreview}
      onUpload={() => undefined}
      canUpload={false}
      isLoading={isLoading}
      isError={isError}
    />
  );
}

export default function MaintenancePage() {
  const dispatch = useAppDispatch();
  const canDelete = useAppSelector((state) => state.auth.user?.role === "Admin");
  const canUpdate = useAppSelector((state) =>
    ["Admin", "Manager"].includes(state.auth.user?.role ?? ""),
  );
  const canManageAttachments = useAppSelector((state) =>
    ["Admin", "Manager", "Staff"].includes(state.auth.user?.role ?? ""),
  );
  const {
    page,
    search,
    sortBy,
    sortDir,
    filters,
    setPage,
    applyFilters,
    clearFilters,
    listParams,
  } = useListState<MaintenanceFilters>({ pageSize, ...defaultSort, filters: defaultEntityFilters });
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<MaintenanceItem | "new" | null>(null);
  const [view, setView] = useState<MaintenanceView>(readMaintenanceView);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError, refetch } = useListMaintenanceQuery(listParams);
  const { data: propsData } = useListPropertiesQuery({ pageSize: 200 });
  const { data: unitsData } = useListUnitsQuery({ pageSize: 200 });
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkItem } = useGetMaintenanceQuery(editId ?? 0, {
    skip: editId === null || !canManageAttachments,
  });
  const [createItem, { isLoading: creating }] = useCreateMaintenanceMutation();
  const [updateItem, { isLoading: updating }] = useUpdateMaintenanceMutation();
  const [deleteItem] = useDeleteMaintenanceMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection(JSON.stringify(listParams));
  const downloadCsv = useDownloadCsv();
  const http = useAuthHttp();

  const editingItem = editing !== null && editing !== "new" ? editing : null;
  const { currentData: attachmentsData, isError: attachmentsError } =
    useListMaintenanceAttachmentsQuery(editingItem?.id ?? 0, {
      skip: editingItem === null,
    });
  const attachments = attachmentsData ?? [];
  const attachmentsPending =
    editingItem !== null && attachmentsData === undefined && !attachmentsError;
  const [uploadAttachment, { isLoading: uploadingAttachment }] =
    useUploadMaintenanceAttachmentMutation();
  const [deleteAttachment] = useDeleteMaintenanceAttachmentMutation();

  const loadAttachmentPreview = useCallback(
    async (attachmentId: number) => {
      if (!editingItem) throw new Error("No maintenance request selected.");
      const response = await http<Blob>({
        url: `/maintenance/${editingItem.id}/attachments/${attachmentId}`,
        responseType: "blob",
      });
      return response.data;
    },
    [editingItem, http],
  );

  const properties = propsData?.items ?? [];
  const units = unitsData?.items ?? [];
  const items = (data?.items ?? []).filter((item) => !isDismissed(item.id));

  const clearAll = () => {
    clearFilters();
  };

  const changeView = (value: string) => {
    if (value !== "list" && value !== "board") return;
    setView(value);
    try {
      window.localStorage.setItem(MAINTENANCE_VIEW_STORAGE_KEY, value);
    } catch {
      // Storage may be unavailable in private browsing or tests.
    }
  };

  const openCreate = () => {
    setForm({ ...emptyForm, propertyId: properties[0]?.id ?? 0 });
    setError("");
    setEditing("new");
  };

  const openEdit = (item: MaintenanceItem) => {
    if (!canManageAttachments) return;
    setForm({
      propertyId: item.propertyId,
      unitId: item.unitId ?? undefined,
      title: item.title,
      description: item.description ?? "",
      priority: item.priority,
      status: item.status,
    });
    setError("");
    setEditing(item);
  };

  const closeEditor = () => {
    setEditing(null);
    setError("");
    clearEditParam();
  };

  useDeepLinkEditor(editId, deepLinkItem, openEdit);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (editingItem && !canUpdate) return;
    setError("");
    try {
      if (editing === "new") {
        const payload: MaintenanceCreate = {
          propertyId: form.propertyId || properties[0]?.id || 0,
          title: form.title,
          description: form.description,
          priority: Number(form.priority),
        };
        if (form.unitId) payload.unitId = Number(form.unitId);
        await createItem(payload).unwrap();
        dispatch(toastAdded("Maintenance request created", "success"));
      } else if (editing) {
        const body: MaintenanceUpdate = {
          title: form.title,
          description: form.description,
          priority: Number(form.priority),
          status: Number(form.status ?? 1),
          updatedAtUtc: editing.updatedAtUtc ?? null,
        };
        await updateItem({ id: editing.id, body }).unwrap();
        dispatch(toastAdded("Maintenance request saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save maintenance request."));
    }
  };

  const changeStatus = async (item: MaintenanceItem, status: number) => {
    await updateItem({
      id: item.id,
      body: {
        title: item.title,
        description: item.description ?? "",
        priority: item.priority,
        status,
        updatedAtUtc: item.updatedAtUtc ?? null,
      },
    }).unwrap();
  };

  const handleMark = async (item: MaintenanceItem, status: number) => {
    try {
      await updateItem({
        id: item.id,
        body: {
          title: item.title,
          description: item.description ?? "",
          priority: item.priority,
          status,
          updatedAtUtc: item.updatedAtUtc ?? null,
        },
      }).unwrap();
      dispatch(toastAdded("Request status updated", "success"));
    } catch (err) {
      dispatch(toastAdded(getErrorMessage(err, "Failed to update request."), "error"));
    }
  };

  const markSelected = async (status: number) => {
    const targets = Array.from(selected)
      .map((id) => items.find((entry) => entry.id === id))
      .filter((item): item is MaintenanceItem => item !== undefined);
    if (targets.length === 0) return;

    const results = await Promise.allSettled(
      targets.map((item) =>
        updateItem({
          id: item.id,
          body: {
            title: item.title,
            description: item.description ?? "",
            priority: item.priority,
            status,
            updatedAtUtc: item.updatedAtUtc ?? null,
          },
        }).unwrap(),
      ),
    );
    clear();
    const succeeded = results.filter((result) => result.status === "fulfilled").length;
    const failed = targets.length - succeeded;
    const verb = status === 2 ? "marked in progress" : status === 4 ? "marked resolved" : "updated";
    if (failed === 0) {
      dispatch(
        toastAdded(`${succeeded} ${succeeded === 1 ? "request" : "requests"} ${verb}`, "success"),
      );
    } else if (succeeded === 0) {
      const firstError = results.find(
        (result): result is PromiseRejectedResult => result.status === "rejected",
      )?.reason;
      dispatch(toastAdded(getErrorMessage(firstError, "Failed to update requests."), "error"));
    } else {
      dispatch(
        toastAdded(
          `Updated ${succeeded} of ${targets.length} requests; ${failed} failed.`,
          "error",
        ),
      );
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      if (target.kind === "single") {
        await deleteItem(target.id).unwrap();
        dismiss(target.id);
        dispatch(toastAdded("Maintenance request deleted", "success"));
        return;
      }

      const outcome = await runBulkDelete(
        target.ids,
        (id) => deleteItem(id).unwrap(),
        "request",
        "requests",
      );
      outcome.succeeded.forEach(dismiss);
      clear();
      dispatch(toastAdded(outcome.message, outcome.severity));
    } catch (err) {
      dispatch(
        toastAdded(
          getErrorMessage(
            err,
            target.kind === "single" ? "Failed to delete request." : "Failed to delete requests.",
          ),
          "error",
        ),
      );
    }
  };

  const exportCsv = () => {
    void downloadCsv("maintenance", { ...listParams }, "maintenance").catch((err) => {
      dispatch(toastAdded(getErrorMessage(err, "Failed to export maintenance CSV."), "error"));
    });
  };

  const propertyLabel = (propertyId: number) => {
    const property = properties.find((item) => item.id === propertyId);
    return property ? `#${propertyId} — ${property.name}` : `#${propertyId}`;
  };

  const unitLabel = (unitId: number) => {
    const unit = units.find((item) => item.id === unitId);
    return unit ? `#${unitId} — ${unit.unitNumber}` : `#${unitId}`;
  };

  const activeFilters: ActiveFilterChip[] = [];
  if (filters.propertyId !== undefined) {
    activeFilters.push({
      key: "propertyId",
      label: "Property",
      value: propertyLabel(filters.propertyId),
      onRemove: () => applyFilters({ filters: { propertyId: undefined } }),
    });
  }
  if (filters.unitId !== undefined) {
    activeFilters.push({
      key: "unitId",
      label: "Unit",
      value: unitLabel(filters.unitId),
      onRemove: () => applyFilters({ filters: { unitId: undefined } }),
    });
  }

  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));
  const showBulkBar = canUpdate || canDelete;
  const showActions = showBulkBar || canManageAttachments;
  const pendingCount =
    pendingDelete?.kind === "bulk" ? pendingDelete.ids.length : pendingDelete ? 1 : 0;
  const pendingLabel = pendingCount === 1 ? "maintenance request" : "maintenance requests";

  const columns: DataTableColumn<MaintenanceItem>[] = [
    {
      id: "title",
      header: "Request",
      sortable: true,
      sortKey: "title",
      cell: (item) => {
        const propertyName =
          properties.find((p) => p.id === item.propertyId)?.name ??
          item.propertyName ??
          `Property #${item.propertyId}`;
        const unitNumber =
          (item.unitId ? units.find((u) => u.id === item.unitId)?.unitNumber : undefined) ??
          item.unitNumber;
        return (
          <div className="min-w-0">
            <p className="font-medium text-ink">
              {item.code ? (
                <span className="mr-1.5 font-mono text-xs text-muted">{item.code}</span>
              ) : null}
              #{item.id} — {item.title || "(no title)"}
            </p>
            <p className="text-xs text-muted">
              {propertyName}
              {unitNumber ? ` • Unit ${unitNumber}` : item.unitId ? ` • Unit #${item.unitId}` : ""}
            </p>
          </div>
        );
      },
    },
    {
      id: "priority",
      header: "Priority",
      sortable: true,
      sortKey: "priority",
      hideOnMobile: true,
      cell: (item) => maintenancePriorityLabel(item.priority),
    },
    {
      id: "status",
      header: "Status",
      sortable: true,
      sortKey: "status",
      cell: (item) => (
        <Badge variant={item.status >= 4 ? "success" : "secondary"}>
          {maintenanceStatusLabel(item.status)}
        </Badge>
      ),
    },
    {
      id: "createdAtUtc",
      header: "Created",
      sortable: true,
      sortKey: "createdAtUtc",
      hideOnMobile: true,
      cell: (item) =>
        item.createdAtUtc ? new Date(item.createdAtUtc).toLocaleString() : "unknown date",
    },
    ...(showActions
      ? [
          {
            id: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (item: MaintenanceItem) => (
              <div className="flex flex-wrap justify-end gap-1">
                {canUpdate ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Edit request ${item.id}`}
                    onClick={() => openEdit(item)}
                  >
                    Edit
                  </Button>
                ) : canManageAttachments ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`View photos for request ${item.id}`}
                    onClick={() => openEdit(item)}
                  >
                    Photos
                  </Button>
                ) : null}
                <RoleGate allow={["Admin", "Manager"]}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Mark request ${item.id} in progress`}
                    className="text-brand-dark hover:bg-brand-soft"
                    onClick={() => void handleMark(item, 2)}
                  >
                    In progress
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Mark request ${item.id} resolved`}
                    className="text-success-dark hover:bg-success-soft"
                    onClick={() => void handleMark(item, 4)}
                  >
                    Resolved
                  </Button>
                </RoleGate>
                <RoleGate allow={["Admin"]}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete request ${item.id}`}
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => setPendingDelete({ kind: "single", id: item.id })}
                  >
                    Delete
                  </Button>
                </RoleGate>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Maintenance"
        addLabel="Request"
        onAdd={openCreate}
        actions={
          <>
            <ToggleGroup
              type="single"
              value={view}
              onValueChange={changeView}
              aria-label="Maintenance view"
              className="shrink-0"
            >
              <ToggleGroupItem value="list" title="List view">
                <ListIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>List</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="board" title="Board view">
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Board</span>
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              type="button"
              variant="secondary"
              aria-label="Export maintenance CSV"
              onClick={exportCsv}
            >
              Export maintenance CSV
            </Button>
          </>
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Title or description"
        activeFilters={activeFilters}
        onClearAll={clearAll}
      >
        <FilterSelect
          label="Property"
          value={filters.propertyId !== undefined ? String(filters.propertyId) : "all"}
          onValueChange={(value) => {
            const propertyId = value === "all" ? undefined : Number(value);
            const patch: Partial<MaintenanceFilters> = { propertyId };
            if (propertyId !== undefined && filters.unitId !== undefined) {
              const selectedUnit = units.find((unit) => unit.id === filters.unitId);
              if (!selectedUnit || selectedUnit.propertyId !== propertyId) {
                patch.unitId = undefined;
              }
            }
            applyFilters({ filters: patch });
          }}
          options={properties.map((property) => ({
            value: String(property.id),
            label: `#${property.id} — ${property.name}`,
          }))}
          allLabel="All properties"
        />
        <FilterSelect
          label="Unit"
          value={filters.unitId !== undefined ? String(filters.unitId) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { unitId: value === "all" ? undefined : Number(value) },
            })
          }
          options={units
            .filter(
              (unit) => filters.propertyId === undefined || unit.propertyId === filters.propertyId,
            )
            .map((unit) => ({
              value: String(unit.id),
              label: `#${unit.id} — ${unit.unitNumber}`,
            }))}
          allLabel="All units"
        />
      </FilterBar>

      {view === "board" ? (
        <MaintenanceBoard
          items={items}
          properties={properties}
          units={units}
          canUpdate={canUpdate}
          onStatusChange={changeStatus}
          onEdit={openEdit}
          onDelete={
            canDelete ? (item) => setPendingDelete({ kind: "single", id: item.id }) : undefined
          }
          onAdd={openCreate}
          renderAttachments={(item) => <BoardItemAttachments key={item.id} requestId={item.id} />}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          errorMessage="Failed to load requests."
          emptyDescription={
            search || activeFilters.length > 0
              ? "Try different filters or clear them to see every request."
              : "Add a maintenance request to get started."
          }
        />
      ) : (
        <>
          {showBulkBar ? (
            <BulkActionBar
              selectedCount={selected.size}
              allSelected={allSelected}
              onToggleAll={() => (allSelected ? clear() : selectAll(items.map((item) => item.id)))}
              onClear={clear}
              onDelete={
                canDelete
                  ? () => setPendingDelete({ kind: "bulk", ids: Array.from(selected) })
                  : undefined
              }
              onMarkInProgress={canUpdate ? () => void markSelected(2) : undefined}
              onMarkResolved={canUpdate ? () => void markSelected(4) : undefined}
            />
          ) : null}

          <DataTable
            title="Requests List"
            tableLabel="Maintenance requests"
            columns={columns}
            data={items}
            sort={{ sortBy, sortDir }}
            onSortChange={(next) => applyFilters(next)}
            selection={
              showBulkBar
                ? {
                    selected,
                    onToggle: toggle,
                    getRowLabel: (item) => `Select request ${item.id}`,
                  }
                : undefined
            }
            isLoading={isLoading}
            isError={isError}
            errorMessage="Failed to load requests."
            onRetry={() => void refetch()}
            emptyTitle="No maintenance requests found"
            emptyDescription={
              search || activeFilters.length > 0
                ? "Try different filters or clear them to see every request."
                : "Add a maintenance request to get started."
            }
            emptyActionLabel="Add your first request"
            onEmptyAction={openCreate}
          />
        </>
      )}

      <PaginationControls
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingLabel}`}
        message={`${pendingCount} ${pendingLabel} will be permanently removed. This action cannot be undone.`}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <RoleGate allow={["Admin", "Manager", "Staff"]}>
        <FormSheet
          open={editing !== null}
          title={
            editing === "new"
              ? "Create maintenance request"
              : canUpdate
                ? "Edit maintenance request"
                : "Maintenance request photos"
          }
          description={
            editing === "new" || canUpdate
              ? "Maintenance request details"
              : "View and manage photos attached to this request."
          }
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            {editing === "new" || canUpdate ? (
              <MaintenanceFields
                form={form}
                setForm={setForm}
                properties={properties}
                units={units}
                editing={editing !== "new"}
              />
            ) : editingItem ? (
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-muted">Request</p>
                  <p className="font-medium text-ink">
                    #{editingItem.id} — {editingItem.title || "(no title)"}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-xs text-muted">Priority</dt>
                    <dd className="text-ink">{maintenancePriorityLabel(editingItem.priority)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Status</dt>
                    <dd className="text-ink">{maintenanceStatusLabel(editingItem.status)}</dd>
                  </div>
                </dl>
                {editingItem.description ? (
                  <div>
                    <p className="text-xs text-muted">Description</p>
                    <p className="whitespace-pre-wrap text-ink">{editingItem.description}</p>
                  </div>
                ) : null}
              </div>
            ) : null}
            {editingItem ? (
              <div className="mt-4 border-t border-line pt-4">
                <MaintenanceAttachments
                  attachments={attachments}
                  loadPreview={loadAttachmentPreview}
                  onUpload={(file) => uploadAttachment({ id: editingItem.id, file }).unwrap()}
                  onDelete={
                    canManageAttachments
                      ? (attachmentId) =>
                          deleteAttachment({
                            id: editingItem.id,
                            attachmentId,
                          }).unwrap()
                      : undefined
                  }
                  isLoading={attachmentsPending}
                  isError={attachmentsError}
                  uploading={uploadingAttachment}
                />
              </div>
            ) : null}
            {error && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeEditor}>
                {editingItem && !canUpdate ? "Close" : "Cancel"}
              </Button>
              {editing === "new" || canUpdate ? (
                <Button
                  type="submit"
                  disabled={creating || updating}
                  aria-label={
                    editing === "new" ? "Create maintenance request" : "Save maintenance request"
                  }
                >
                  {creating || updating
                    ? "Saving..."
                    : editing === "new"
                      ? "Create Request"
                      : "Save Changes"}
                </Button>
              ) : null}
            </div>
          </form>
        </FormSheet>
      </RoleGate>
    </div>
  );
}
