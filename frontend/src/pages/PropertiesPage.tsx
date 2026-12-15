import { useState } from "react";
import {
  useListPropertiesQuery,
  useGetPropertyQuery,
  useCreatePropertyMutation,
  useUpdatePropertyMutation,
  useDeletePropertyMutation,
} from "../services/endpoints/propertiesApi";
import type { Property, PropertyCreate } from "../types/property";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import RoleGate from "../features/auth/RoleGate";
import { getErrorMessage } from "../lib/errors";
import { runBulkDelete } from "../lib/bulk";
import { useDismissedIds } from "../hooks/useDismissedIds";
import useDownloadCsv from "../hooks/useDownloadCsv";
import { useEditParam } from "../hooks/useEditParam";
import { useDeepLinkEditor } from "../hooks/useDeepLinkEditor";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import RowEditButton from "../components/ui/RowEditButton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import SortFields, { type SortValue } from "../components/ui/SortFields";

const emptyForm: PropertyCreate = {
  name: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  zip: "",
  country: "",
  description: "",
};

const sortOptions = [
  { value: "createdAt", label: "Created" },
  { value: "name", label: "Name" },
  { value: "city", label: "City" },
] as const;

const defaultSort: SortValue = { sortBy: "createdAt", sortDir: "desc" };
const pageSize = 20;

type FieldProps = {
  form: PropertyCreate;
  setForm: (next: PropertyCreate) => void;
};

function PropertyFields({ form, setForm }: FieldProps) {
  const update = (key: keyof PropertyCreate, value: string) => setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2 field">
        <label htmlFor="prop-name" className="field-label">
          Name
        </label>
        <input
          id="prop-name"
          className="field-input"
          value={form.name}
          onChange={(e) => update("name", e.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="prop-addr1" className="field-label">
          Address Line 1
        </label>
        <input
          id="prop-addr1"
          className="field-input"
          value={form.addressLine1}
          onChange={(e) => update("addressLine1", e.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="prop-addr2" className="field-label">
          Address Line 2 (optional)
        </label>
        <input
          id="prop-addr2"
          className="field-input"
          value={form.addressLine2 ?? ""}
          onChange={(e) => update("addressLine2", e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="prop-city" className="field-label">
          City
        </label>
        <input
          id="prop-city"
          className="field-input"
          value={form.city}
          onChange={(e) => update("city", e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="prop-state" className="field-label">
          State
        </label>
        <input
          id="prop-state"
          className="field-input"
          value={form.state}
          onChange={(e) => update("state", e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="prop-zip" className="field-label">
          ZIP / Postal
        </label>
        <input
          id="prop-zip"
          className="field-input"
          value={form.zip}
          onChange={(e) => update("zip", e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="prop-country" className="field-label">
          Country
        </label>
        <input
          id="prop-country"
          className="field-input"
          value={form.country}
          onChange={(e) => update("country", e.target.value)}
          required
        />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="prop-desc" className="field-label">
          Description (optional)
        </label>
        <textarea
          id="prop-desc"
          className="field-input"
          value={form.description ?? ""}
          onChange={(e) => update("description", e.target.value)}
        />
      </div>
    </div>
  );
}

export default function PropertiesPage() {
  const dispatch = useAppDispatch();
  const role = useAppSelector((state) => state.auth.user?.role);
  const canManage = role === "Admin" || role === "Manager";
  const canDelete = role === "Admin";
  const { page, search, sortBy, sortDir, setPage, applyFilters, clearFilters, listParams } =
    useListState({
      pageSize,
      ...defaultSort,
    });
  const [draftSearch, setDraftSearch] = useState(search);
  const [draftSort, setDraftSort] = useState<SortValue>({ sortBy, sortDir });
  const [filterOpen, setFilterOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Property | "new" | null>(null);
  const [form, setForm] = useState<PropertyCreate>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError } = useListPropertiesQuery(listParams);
  const { editId, clearEditParam } = useEditParam();
  const { data: deepLinkProperty } = useGetPropertyQuery(editId ?? 0, {
    skip: editId === null || !canManage,
  });
  const [createProperty, { isLoading: creating }] = useCreatePropertyMutation();
  const [updateProperty, { isLoading: updating }] = useUpdatePropertyMutation();
  const [deleteProperty] = useDeletePropertyMutation();
  const { dismiss, isDismissed } = useDismissedIds();
  const { selected, toggle, selectAll, clear } = useSelection(JSON.stringify(listParams));
  const downloadCsv = useDownloadCsv();

  const properties = (data?.items ?? []).filter((property) => !isDismissed(property.id));

  const openFilter = () => {
    setDraftSearch(search);
    setDraftSort({ sortBy, sortDir });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    applyFilters({
      search: draftSearch.trim(),
      sortBy: draftSort.sortBy,
      sortDir: draftSort.sortDir,
    });
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraftSearch("");
    setDraftSort(defaultSort);
    clearFilters();
    setFilterOpen(false);
  };

  const openCreate = () => {
    setForm(emptyForm);
    setError("");
    setEditing("new");
  };

  const openEdit = (property: Property) => {
    if (!canManage) return;
    const { name, description, addressLine1, addressLine2, city, state, zip, country } = property;
    setForm({
      name,
      description: description ?? "",
      addressLine1,
      addressLine2: addressLine2 ?? "",
      city,
      state,
      zip,
      country,
    });
    setError("");
    setEditing(property);
  };

  const closeEditor = () => {
    setEditing(null);
    setError("");
    clearEditParam();
  };

  useDeepLinkEditor(editId, deepLinkProperty, openEdit);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      if (editing === "new") {
        await createProperty(form).unwrap();
        dispatch(toastAdded("Property created", "success"));
      } else if (editing) {
        await updateProperty({ id: editing.id, body: form }).unwrap();
        dispatch(toastAdded("Property saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save property."));
    }
  };

  const confirmDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;

    try {
      if (target.kind === "single") {
        await deleteProperty(target.id).unwrap();
        dismiss(target.id);
        dispatch(toastAdded("Property deleted", "success"));
        return;
      }

      const outcome = await runBulkDelete(
        target.ids,
        (id) => deleteProperty(id).unwrap(),
        "property",
        "properties",
      );
      outcome.succeeded.forEach(dismiss);
      clear();
      dispatch(toastAdded(outcome.message, outcome.severity));
    } catch (err) {
      dispatch(
        toastAdded(
          getErrorMessage(
            err,
            target.kind === "single"
              ? "Failed to delete property."
              : "Failed to delete properties.",
          ),
          "error",
        ),
      );
    }
  };

  const exportCsv = () => {
    void downloadCsv("properties", { ...listParams }, "properties").catch((err) => {
      dispatch(toastAdded(getErrorMessage(err, "Failed to export properties CSV."), "error"));
    });
  };

  const allSelected =
    properties.length > 0 && properties.every((property) => selected.has(property.id));
  const pendingCount =
    pendingDelete?.kind === "bulk" ? pendingDelete.ids.length : pendingDelete ? 1 : 0;
  const pendingLabel = pendingCount === 1 ? "property" : "properties";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Properties"
        filterLabel="Filter properties"
        onFilter={openFilter}
        addLabel={canManage ? "Property" : undefined}
        onAdd={canManage ? openCreate : undefined}
        actions={
          <Button
            type="button"
            variant="secondary"
            aria-label="Export properties CSV"
            onClick={exportCsv}
          >
            Export properties CSV
          </Button>
        }
      />

      {canDelete ? (
        <BulkActionBar
          selectedCount={selected.size}
          allSelected={allSelected}
          onToggleAll={() =>
            allSelected ? clear() : selectAll(properties.map((property) => property.id))
          }
          onClear={clear}
          onDelete={() => setPendingDelete({ kind: "bulk", ids: Array.from(selected) })}
        />
      ) : null}

      <div className="panel">
        <h2 className="panel-title">
          <span>Properties List</span>
          <span aria-hidden="true" className="sort-hint text-muted">
            {sortBy === "createdAt" && sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </h2>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load properties.</p>
        ) : (
          <ul className="list">
            {properties.map((property) => {
              const rowContent = (
                <>
                  <span className="row-title block">
                    Property #{property.id} — {property.name}
                  </span>
                  <span className="row-meta block">
                    {property.addressLine1}
                    {property.addressLine2 ? `, ${property.addressLine2}` : ""}, {property.city},{" "}
                    {property.state} {property.zip}, {property.country}
                  </span>
                </>
              );

              return (
                <li key={property.id} className="list-row">
                  {canDelete ? (
                    <input
                      type="checkbox"
                      aria-label={`Select property ${property.name}`}
                      checked={selected.has(property.id)}
                      onChange={() => toggle(property.id)}
                      className="shrink-0"
                    />
                  ) : null}
                  {canManage ? (
                    <RowEditButton
                      label={`Edit property ${property.name}`}
                      onClick={() => openEdit(property)}
                    >
                      {rowContent}
                    </RowEditButton>
                  ) : (
                    <div className="list-row-content">{rowContent}</div>
                  )}
                  <RoleGate allow={["Admin"]}>
                    <button
                      aria-label={`Delete property ${property.name}`}
                      onClick={() => setPendingDelete({ kind: "single", id: property.id })}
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

      <Modal open={filterOpen} title="Filter properties" onClose={() => setFilterOpen(false)}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <div className="field">
            <label htmlFor="property-filter-search" className="field-label">
              Search
            </label>
            <input
              id="property-filter-search"
              className="field-input"
              placeholder="Name, city, state or address"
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
            <Button type="submit" aria-label="Apply property filters">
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
          title={editing === "new" ? "Create property" : "Edit property"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <PropertyFields form={form} setForm={setForm} />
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
                aria-label={editing === "new" ? "Create Property" : "Save Property"}
              >
                {creating || updating
                  ? "Saving..."
                  : editing === "new"
                    ? "Create Property"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      </RoleGate>
    </div>
  );
}
