import { useState } from "react";
import {
  useListUnitsQuery,
  useGetUnitQuery,
  useCreateUnitMutation,
  useUpdateUnitMutation,
  useDeleteUnitMutation,
} from "../services/endpoints/unitsApi";
import type { Unit, UnitUpdate } from "../services/endpoints/unitsApi";
import { useListPropertiesQuery } from "../services/endpoints/propertiesApi";
import { useListLeasesQuery } from "../services/endpoints/leasesApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import { formatCurrency } from "../lib/currency";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import RowEditButton from "../components/ui/RowEditButton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import SortFields, { type SortValue } from "../components/ui/SortFields";
import RoleGate from "../features/auth/RoleGate";
import { getErrorMessage } from "../lib/errors";
import { runBulkDelete } from "../lib/bulk";
import { useDismissedIds } from "../hooks/useDismissedIds";
import useDownloadCsv from "../hooks/useDownloadCsv";
import { useEditParam } from "../hooks/useEditParam";
import { useDeepLinkEditor } from "../hooks/useDeepLinkEditor";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";

const emptyForm: UnitUpdate = {
  propertyId: 0,
  unitNumber: "",
  bedrooms: 0,
  bathrooms: 0,
  rent: 0,
  sizeSqFt: 0,
  isOccupied: false,
};

const sortOptions = [
  { value: "id", label: "Created" },
  { value: "unitNumber", label: "Unit number" },
  { value: "rent", label: "Rent" },
] as const;

const defaultSort: SortValue = { sortBy: "id", sortDir: "desc" };
const pageSize = 20;

type UnitFilters = { propertyId?: number };
const defaultFilters: UnitFilters = { propertyId: undefined };

function UnitFields({
  form,
  setForm,
  properties,
}: {
  form: UnitUpdate;
  setForm: (next: UnitUpdate) => void;
  properties: Array<{ id: number; name: string }>;
}) {
  const update = <K extends keyof UnitUpdate>(key: K, value: UnitUpdate[K]) =>
    setForm({ ...form, [key]: value });

  return (
    <>
      <div className="mb-3 rounded-md border border-line bg-surface-muted p-3 text-sm">
        <label htmlFor="unit-prop-select" className="mb-2 block font-medium">
          Property
        </label>
        <select
          id="unit-prop-select"
          className="field-input"
          value={form.propertyId || properties[0]?.id || 0}
          onChange={(e) => update("propertyId", Number(e.target.value))}
        >
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              #{p.id} — {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field">
          <label htmlFor="unit-number" className="field-label">
            Unit Number
          </label>
          <input
            id="unit-number"
            className="field-input"
            value={form.unitNumber}
            onChange={(e) => update("unitNumber", e.target.value)}
            placeholder="e.g., 2A"
            required
          />
        </div>
        <div className="field">
          <label htmlFor="unit-bedrooms" className="field-label">
            Bedrooms
          </label>
          <input
            id="unit-bedrooms"
            className="field-input"
            type="number"
            min={0}
            value={form.bedrooms}
            onChange={(e) => update("bedrooms", Number(e.target.value))}
          />
        </div>
        <div className="field">
          <label htmlFor="unit-bathrooms" className="field-label">
            Bathrooms
          </label>
          <input
            id="unit-bathrooms"
            className="field-input"
            type="number"
            min={0}
            value={form.bathrooms}
            onChange={(e) => update("bathrooms", Number(e.target.value))}
          />
        </div>
        <div className="field">
          <label htmlFor="unit-rent" className="field-label">
            Monthly Rent (USD)
          </label>
          <input
            id="unit-rent"
            className="field-input"
            type="number"
            min={0}
            step="0.01"
            value={form.rent}
            onChange={(e) => update("rent", Number(e.target.value))}
          />
        </div>
        <div className="field">
          <label htmlFor="unit-size" className="field-label">
            Size (sqft)
          </label>
          <input
            id="unit-size"
            className="field-input"
            type="number"
            min={0}
            value={form.sizeSqFt}
            onChange={(e) => update("sizeSqFt", Number(e.target.value))}
          />
        </div>
      </div>
    </>
  );
}

export default function UnitsPage() {
  const dispatch = useAppDispatch();
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const canDelete = role === "Admin";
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
  } = useListState<UnitFilters>({ pageSize, ...defaultSort, filters: defaultFilters });
  const [draftPropertyId, setDraftPropertyId] = useState(
    filters.propertyId ? String(filters.propertyId) : "",
  );
  const [draftSearch, setDraftSearch] = useState(search);
  const [draftSort, setDraftSort] = useState<SortValue>({ sortBy, sortDir });
  const [filterOpen, setFilterOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Unit | "new" | null>(null);
  const [form, setForm] = useState<UnitUpdate>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError } = useListUnitsQuery(listParams);
  const { data: leasesData } = useListLeasesQuery({ pageSize: 200 });
  const { data: propsData } = useListPropertiesQuery({ pageSize: 200 });
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkUnit } = useGetUnitQuery(editId ?? 0, {
    skip: editId === null || !canManage,
  });
  const [createUnit, { isLoading: creating }] = useCreateUnitMutation();
  const [updateUnit, { isLoading: updating }] = useUpdateUnitMutation();
  const [deleteUnit] = useDeleteUnitMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection(JSON.stringify(listParams));
  const downloadCsv = useDownloadCsv();

  const properties = propsData?.items ?? [];
  const units = (data?.items ?? []).filter((unit) => !isDismissed(unit.id));
  const leases = leasesData?.items ?? [];
  const unitsWithOccupancy = units.map((unit) => ({
    ...unit,
    isOccupied:
      unit.isOccupied || leases.some((lease) => lease.unitId === unit.id && lease.isActive),
  }));

  const openFilter = () => {
    setDraftPropertyId(filters.propertyId ? String(filters.propertyId) : "");
    setDraftSearch(search);
    setDraftSort({ sortBy, sortDir });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    applyFilters({
      filters: { propertyId: draftPropertyId.trim() ? Number(draftPropertyId) : undefined },
      search: draftSearch.trim(),
      sortBy: draftSort.sortBy,
      sortDir: draftSort.sortDir,
    });
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraftPropertyId("");
    setDraftSearch("");
    setDraftSort(defaultSort);
    clearFilters();
    setFilterOpen(false);
  };

  const openCreate = () => {
    setForm({ ...emptyForm, propertyId: properties[0]?.id ?? 0 });
    setError("");
    setEditing("new");
  };

  const openEdit = (unit: Unit) => {
    if (!canManage) return;
    setForm({
      propertyId: unit.propertyId,
      unitNumber: unit.unitNumber,
      bedrooms: unit.bedrooms,
      bathrooms: unit.bathrooms,
      rent: unit.rent,
      sizeSqFt: unit.sizeSqFt,
      isOccupied: unit.isOccupied,
    });
    setError("");
    setEditing(unit);
  };

  const closeEditor = () => {
    setEditing(null);
    setError("");
    clearEditParam();
  };

  useDeepLinkEditor(editId, deepLinkUnit, openEdit);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = { ...form, propertyId: form.propertyId || properties[0]?.id || 0 };
    if (!body.propertyId) {
      setError("Create a property before adding a unit.");
      return;
    }
    setError("");
    try {
      if (editing === "new") {
        await createUnit(body).unwrap();
        dispatch(toastAdded("Unit created", "success"));
      } else if (editing) {
        await updateUnit({ id: editing.id, body }).unwrap();
        dispatch(toastAdded("Unit saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save unit."));
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      if (target.kind === "single") {
        await deleteUnit(target.id).unwrap();
        dismiss(target.id);
        dispatch(toastAdded("Unit deleted", "success"));
        return;
      }

      const outcome = await runBulkDelete(
        target.ids,
        (id) => deleteUnit(id).unwrap(),
        "unit",
        "units",
      );
      outcome.succeeded.forEach(dismiss);
      clear();
      dispatch(toastAdded(outcome.message, outcome.severity));
    } catch (err) {
      dispatch(
        toastAdded(
          getErrorMessage(
            err,
            target.kind === "single" ? "Failed to delete unit." : "Failed to delete units.",
          ),
          "error",
        ),
      );
    }
  };

  const exportCsv = () => {
    void downloadCsv("units", { ...listParams }, "units").catch((err) => {
      dispatch(toastAdded(getErrorMessage(err, "Failed to export units CSV."), "error"));
    });
  };

  const allSelected =
    unitsWithOccupancy.length > 0 && unitsWithOccupancy.every((unit) => selected.has(unit.id));
  const pendingCount =
    pendingDelete?.kind === "bulk" ? pendingDelete.ids.length : pendingDelete ? 1 : 0;
  const pendingLabel = pendingCount === 1 ? "unit" : "units";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Units"
        filterLabel="Filter units"
        onFilter={openFilter}
        addLabel={canManage ? "Unit" : undefined}
        onAdd={canManage ? openCreate : undefined}
        actions={
          <Button
            type="button"
            variant="secondary"
            aria-label="Export units CSV"
            onClick={exportCsv}
          >
            Export units CSV
          </Button>
        }
      />

      {canDelete ? (
        <BulkActionBar
          selectedCount={selected.size}
          allSelected={allSelected}
          onToggleAll={() =>
            allSelected ? clear() : selectAll(unitsWithOccupancy.map((unit) => unit.id))
          }
          onClear={clear}
          onDelete={() => setPendingDelete({ kind: "bulk", ids: Array.from(selected) })}
        />
      ) : null}

      <div className="panel">
        <h2 className="panel-title">
          <span>Units List</span>
          <span aria-hidden="true" className="sort-hint text-muted">
            {sortBy === "id" && sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </h2>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load units.</p>
        ) : (
          <ul className="list">
            {unitsWithOccupancy.map((unit) => {
              const rowContent = (
                <>
                  <span className="row-title block">
                    Unit #{unit.id} — {unit.unitNumber} • Property #{unit.propertyId}
                  </span>
                  <span className="row-meta block">
                    {unit.bedrooms} br / {unit.bathrooms} ba • {formatCurrency(unit.rent)} •{" "}
                    {unit.sizeSqFt} sqft •{" "}
                    <span
                      className={`status-badge ${unit.isOccupied ? "status-active" : "status-inactive"}`}
                    >
                      {unit.isOccupied ? "Occupied" : "Vacant"}
                    </span>
                  </span>
                </>
              );

              return (
                <li key={unit.id} className="list-row">
                  {canDelete ? (
                    <input
                      type="checkbox"
                      aria-label={`Select unit ${unit.unitNumber}`}
                      checked={selected.has(unit.id)}
                      onChange={() => toggle(unit.id)}
                      className="shrink-0"
                    />
                  ) : null}
                  {canManage ? (
                    <RowEditButton
                      label={`Edit unit ${unit.unitNumber}`}
                      onClick={() => openEdit(unit)}
                    >
                      {rowContent}
                    </RowEditButton>
                  ) : (
                    <div className="list-row-content">{rowContent}</div>
                  )}
                  <RoleGate allow={["Admin"]}>
                    <button
                      aria-label={`Delete unit ${unit.unitNumber}`}
                      onClick={() => setPendingDelete({ kind: "single", id: unit.id })}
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

      <Modal open={filterOpen} title="Filter units" onClose={() => setFilterOpen(false)}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <div className="field">
            <label htmlFor="units-filter-propertyId" className="field-label">
              Property ID
            </label>
            <input
              id="units-filter-propertyId"
              className="field-input"
              type="number"
              min={1}
              placeholder="e.g., 1"
              value={draftPropertyId}
              onChange={(event) => setDraftPropertyId(event.target.value)}
            />
          </div>
          <div className="mt-3 field">
            <label htmlFor="units-filter-search" className="field-label">
              Unit number
            </label>
            <input
              id="units-filter-search"
              className="field-input"
              placeholder="e.g., 2A"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
            />
          </div>
          <div className="mt-3">
            <SortFields options={sortOptions} value={draftSort} onChange={setDraftSort} />
          </div>
          <div className="form-actions">
            <Button variant="secondary" type="button" onClick={clearFilter}>
              Clear
            </Button>
            <Button type="submit" aria-label="Apply property filter">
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

      <RoleGate allow={["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Create unit" : "Edit unit"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <UnitFields form={form} setForm={setForm} properties={properties} />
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
                aria-label={editing === "new" ? "Create Unit" : "Save Unit"}
              >
                {creating || updating
                  ? "Saving..."
                  : editing === "new"
                    ? "Create Unit"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      </RoleGate>
    </div>
  );
}
