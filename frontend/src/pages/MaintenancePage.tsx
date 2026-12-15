import { useState } from "react";
import {
  useListMaintenanceQuery,
  useGetMaintenanceQuery,
  useCreateMaintenanceMutation,
  useUpdateMaintenanceMutation,
  useDeleteMaintenanceMutation,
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
import RowEditButton from "../components/ui/RowEditButton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import SortFields from "../components/ui/SortFields";
import RoleGate from "../features/auth/RoleGate";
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
import { useEditParam } from "../hooks/useEditParam";
import { useDeepLinkEditor } from "../hooks/useDeepLinkEditor";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";

type MaintenanceFilters = { propertyId?: number; unitId?: number };
type MaintenanceDraft = MaintenanceFilters & {
  search: string;
  sortBy: string;
  sortDir: "asc" | "desc";
};
type FormState = MaintenanceCreate & { status?: number };

const emptyForm: FormState = { propertyId: 0, title: "", description: "", priority: 2 };

const sortOptions = [
  { value: "createdAtUtc", label: "Created" },
  { value: "title", label: "Title" },
  { value: "priority", label: "Priority" },
  { value: "status", label: "Status" },
] as const;

const defaultSort = { sortBy: "createdAtUtc", sortDir: "desc" } as const;
const pageSize = 20;
const defaultEntityFilters: MaintenanceFilters = { propertyId: undefined, unitId: undefined };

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

export default function MaintenancePage() {
  const dispatch = useAppDispatch();
  const canDelete = useAppSelector((state) => state.auth.user?.role === "Admin");
  const canUpdate = useAppSelector((state) =>
    ["Admin", "Manager"].includes(state.auth.user?.role ?? ""),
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
  const [draft, setDraft] = useState<MaintenanceDraft>({
    sortBy,
    sortDir,
    search,
    propertyId: filters.propertyId,
    unitId: filters.unitId,
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<MaintenanceItem | "new" | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError } = useListMaintenanceQuery(listParams);
  const { data: propsData } = useListPropertiesQuery({ pageSize: 200 });
  const { data: unitsData } = useListUnitsQuery({ pageSize: 200 });
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkItem } = useGetMaintenanceQuery(editId ?? 0, {
    skip: editId === null || !canUpdate,
  });
  const [createItem, { isLoading: creating }] = useCreateMaintenanceMutation();
  const [updateItem, { isLoading: updating }] = useUpdateMaintenanceMutation();
  const [deleteItem] = useDeleteMaintenanceMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection(JSON.stringify(listParams));
  const downloadCsv = useDownloadCsv();

  const properties = propsData?.items ?? [];
  const units = unitsData?.items ?? [];
  const items = (data?.items ?? []).filter((item) => !isDismissed(item.id));

  const updateDraft = (patch: Partial<MaintenanceDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const openFilter = () => {
    setDraft({ sortBy, sortDir, search, propertyId: filters.propertyId, unitId: filters.unitId });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    applyFilters({
      search: draft.search.trim(),
      sortBy: draft.sortBy,
      sortDir: draft.sortDir,
      filters: { propertyId: draft.propertyId, unitId: draft.unitId },
    });
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraft({ ...defaultSort, search: "" });
    clearFilters();
    setFilterOpen(false);
  };

  const openCreate = () => {
    setForm({ ...emptyForm, propertyId: properties[0]?.id ?? 0 });
    setError("");
    setEditing("new");
  };

  const openEdit = (item: MaintenanceItem) => {
    if (!canUpdate) return;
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
        };
        await updateItem({ id: editing.id, body }).unwrap();
        dispatch(toastAdded("Maintenance request saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save maintenance request."));
    }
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

  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));
  const showBulkBar = canUpdate || canDelete;
  const pendingCount =
    pendingDelete?.kind === "bulk" ? pendingDelete.ids.length : pendingDelete ? 1 : 0;
  const pendingLabel = pendingCount === 1 ? "maintenance request" : "maintenance requests";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Maintenance"
        filterLabel="Filter maintenance requests"
        onFilter={openFilter}
        addLabel="Request"
        onAdd={openCreate}
        actions={
          <Button
            type="button"
            variant="secondary"
            aria-label="Export maintenance CSV"
            onClick={exportCsv}
          >
            Export maintenance CSV
          </Button>
        }
      />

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

      <div className="panel">
        <h2 className="panel-title">
          <span>Requests List</span>
          <span aria-hidden="true" className="sort-hint text-muted">
            {sortBy === "createdAtUtc" && sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </h2>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load requests.</p>
        ) : (
          <ul className="list">
            {items.map((item) => {
              const rowContent = (
                <>
                  <span className="row-title block">
                    #{item.id} — {item.title || "(no title)"}{" "}
                    <span className="text-sm text-muted">
                      • {maintenancePriorityLabel(item.priority)} •{" "}
                    </span>
                    <span
                      className={`status-badge ${item.status >= 4 ? "status-active" : "status-inactive"}`}
                    >
                      {maintenanceStatusLabel(item.status)}
                    </span>
                  </span>
                  <span className="row-meta block">
                    Property #{item.propertyId}
                    {item.unitId ? ` • Unit #${item.unitId}` : ""} •{" "}
                    {item.createdAtUtc
                      ? new Date(item.createdAtUtc).toLocaleString()
                      : "unknown date"}
                  </span>
                </>
              );

              return (
                <li key={item.id} className="list-row">
                  {showBulkBar ? (
                    <input
                      type="checkbox"
                      aria-label={`Select request ${item.id}`}
                      checked={selected.has(item.id)}
                      onChange={() => toggle(item.id)}
                      className="shrink-0"
                    />
                  ) : null}
                  {canUpdate ? (
                    <RowEditButton label={`Edit request ${item.id}`} onClick={() => openEdit(item)}>
                      {rowContent}
                    </RowEditButton>
                  ) : (
                    <div className="list-row-content">{rowContent}</div>
                  )}
                  <RoleGate allow={["Admin", "Manager"]}>
                    <div className="relative z-20 flex gap-2">
                      <button
                        type="button"
                        aria-label={`Mark request ${item.id} in progress`}
                        onClick={() => handleMark(item, 2)}
                        className="row-action-brand"
                      >
                        Mark request {item.id} in progress
                      </button>
                      <button
                        type="button"
                        aria-label={`Mark request ${item.id} resolved`}
                        onClick={() => handleMark(item, 4)}
                        className="row-action-success"
                      >
                        Mark request {item.id} resolved
                      </button>
                    </div>
                  </RoleGate>
                  <RoleGate allow={["Admin"]}>
                    <button
                      aria-label={`Delete request ${item.id}`}
                      onClick={() => setPendingDelete({ kind: "single", id: item.id })}
                      className="row-action"
                    >
                      Delete
                    </button>
                  </RoleGate>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <PaginationControls
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />

      <Modal
        open={filterOpen}
        title="Filter maintenance requests"
        onClose={() => setFilterOpen(false)}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="field">
              <label htmlFor="mnt-filter-prop" className="field-label">
                Property ID
              </label>
              <input
                id="mnt-filter-prop"
                className="field-input"
                type="number"
                min={1}
                placeholder="e.g., 1"
                value={draft.propertyId ?? ""}
                onChange={(event) =>
                  updateDraft({
                    propertyId: event.target.value ? Number(event.target.value) : undefined,
                  })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="mnt-filter-unit" className="field-label">
                Unit ID
              </label>
              <input
                id="mnt-filter-unit"
                className="field-input"
                type="number"
                min={1}
                placeholder="optional"
                value={draft.unitId ?? ""}
                onChange={(event) =>
                  updateDraft({
                    unitId: event.target.value ? Number(event.target.value) : undefined,
                  })
                }
              />
            </div>
            <div className="col-span-2 field">
              <label htmlFor="mnt-filter-search" className="field-label">
                Title or description
              </label>
              <input
                id="mnt-filter-search"
                className="field-input"
                placeholder="e.g., Leak"
                value={draft.search}
                onChange={(event) => updateDraft({ search: event.target.value })}
              />
            </div>
          </div>
          <div className="mt-3">
            <SortFields
              options={sortOptions}
              value={{ sortBy: draft.sortBy, sortDir: draft.sortDir }}
              onChange={(value) => updateDraft(value)}
            />
          </div>
          <div className="form-actions">
            <Button variant="secondary" type="button" onClick={clearFilter}>
              Clear
            </Button>
            <Button type="submit" aria-label="Apply maintenance filters">
              Apply
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingLabel}`}
        message={`${pendingCount} ${pendingLabel} will be permanently removed. This action cannot be undone.`}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <RoleGate allow={editing === "new" ? ["Admin", "Manager", "Staff"] : ["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Create maintenance request" : "Edit maintenance request"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <MaintenanceFields
              form={form}
              setForm={setForm}
              properties={properties}
              units={units}
              editing={editing !== "new"}
            />
            {error && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeEditor}>
                Cancel
              </Button>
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
            </div>
          </form>
        </Modal>
      </RoleGate>
    </div>
  );
}
