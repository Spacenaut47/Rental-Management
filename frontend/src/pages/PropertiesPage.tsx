import { useState } from "react";
import {
  useListPropertiesQuery,
  useCreatePropertyMutation,
  useUpdatePropertyMutation,
  useDeletePropertyMutation,
} from "../services/endpoints/propertiesApi";
import type { Property, PropertyCreate } from "../types/property";
import { useAppDispatch } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import RoleGate from "../features/auth/RoleGate";
import { getErrorMessage } from "../lib/errors";
import { useDismissedIds } from "../hooks/useDismissedIds";
import Button from "../components/ui/Button";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import Pagination from "../components/ui/Pagination";
import SortFields, { type SortValue } from "../components/ui/SortFields";

const emptyForm: PropertyCreate = {
  name: "",
  addressLine1: "",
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
  const update = (key: keyof PropertyCreate, value: string) =>
    setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2 field">
        <label htmlFor="prop-name" className="field-label">Name</label>
        <input id="prop-name" className="field-input" value={form.name} onChange={(e) => update("name", e.target.value)} required />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="prop-addr1" className="field-label">Address Line 1</label>
        <input id="prop-addr1" className="field-input" value={form.addressLine1} onChange={(e) => update("addressLine1", e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="prop-city" className="field-label">City</label>
        <input id="prop-city" className="field-input" value={form.city} onChange={(e) => update("city", e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="prop-state" className="field-label">State</label>
        <input id="prop-state" className="field-input" value={form.state} onChange={(e) => update("state", e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="prop-zip" className="field-label">ZIP / Postal</label>
        <input id="prop-zip" className="field-input" value={form.zip} onChange={(e) => update("zip", e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="prop-country" className="field-label">Country</label>
        <input id="prop-country" className="field-input" value={form.country} onChange={(e) => update("country", e.target.value)} required />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="prop-desc" className="field-label">Description (optional)</label>
        <textarea id="prop-desc" className="field-input" value={form.description ?? ""} onChange={(e) => update("description", e.target.value)} />
      </div>
    </div>
  );
}

export default function PropertiesPage() {
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [sort, setSort] = useState<SortValue>(defaultSort);
  const [draftSort, setDraftSort] = useState<SortValue>(defaultSort);
  const [filterOpen, setFilterOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const { data, isLoading, isError } = useListPropertiesQuery({
    page,
    pageSize,
    search: search || undefined,
    sortBy: sort.sortBy,
    sortDir: sort.sortDir,
  });
  const [createProperty, { isLoading: creating }] = useCreatePropertyMutation();
  const [updateProperty, { isLoading: updating }] = useUpdatePropertyMutation();
  const [deleteProperty] = useDeletePropertyMutation();
  const { dismiss, isDismissed } = useDismissedIds();

  const properties = (data?.items ?? []).filter((property) => !isDismissed(property.id));

  const openFilter = () => {
    setDraftSearch(search);
    setDraftSort(sort);
    setFilterOpen(true);
  };

  const applyFilter = () => {
    setSearch(draftSearch.trim());
    setSort(draftSort);
    setPage(1);
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraftSearch("");
    setDraftSort(defaultSort);
    setSearch("");
    setSort(defaultSort);
    setPage(1);
    setFilterOpen(false);
  };

  const [editing, setEditing] = useState<Property | "new" | null>(null);
  const [form, setForm] = useState<PropertyCreate>(emptyForm);
  const [error, setError] = useState("");

  const openCreate = () => {
    setForm(emptyForm);
    setError("");
    setEditing("new");
  };

  const openEdit = (property: Property) => {
    const { name, description, addressLine1, city, state, zip, country } = property;
    setForm({ name, description: description ?? "", addressLine1, city, state, zip, country });
    setError("");
    setEditing(property);
  };

  const closeEditor = () => {
    setEditing(null);
    setError("");
  };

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
    const id = confirmId;
    setConfirmId(null);
    if (id === null) return;
    try {
      await deleteProperty(id).unwrap();
      dismiss(id);
      dispatch(toastAdded("Property deleted", "success"));
    } catch (err) {
      dispatch(toastAdded(getErrorMessage(err, "Failed to delete property."), "error"));
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Properties"
        filterLabel="Filter properties"
        onFilter={openFilter}
        addLabel="Property"
        onAdd={openCreate}
      />

      <div className="panel">
        <h2 className="panel-title">
          <span>Properties List</span>
          <span aria-hidden="true" className="sort-hint">
            {sort.sortBy === "createdAt" && sort.sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </h2>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load properties.</p>
        ) : (
          <ul className="list">
            {properties.map((property) => (
              <li key={property.id} className="list-row">
                <button
                  type="button"
                  aria-label={`Edit property ${property.name}`}
                  onClick={() => openEdit(property)}
                  className="list-row-start"
                >
                  <div className="row-title">Property #{property.id} — {property.name}</div>
                  <div className="row-meta">
                    {property.addressLine1}, {property.city}, {property.state} {property.zip}, {property.country}
                  </div>
                </button>
                <RoleGate allow={["Admin"]}>
                  <button
                    aria-label={`Delete property ${property.name}`}
                    onClick={() => setConfirmId(property.id)}
                    className="row-action"
                  >
                    Delete
                  </button>
                </RoleGate>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Pagination page={data?.page ?? page} pageSize={data?.pageSize ?? pageSize} total={data?.total ?? 0} onPageChange={setPage} />

      <Modal open={filterOpen} title="Filter properties" onClose={() => setFilterOpen(false)}>
        <form onSubmit={(event) => { event.preventDefault(); applyFilter(); }}>
          <div className="field">
            <label htmlFor="property-filter-search" className="field-label">Search</label>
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
            <Button variant="secondary" type="button" onClick={clearFilter}>Clear</Button>
            <Button type="submit" aria-label="Apply property filters">Apply</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmId !== null}
        title="Delete property"
        message="This property will be permanently removed. This action cannot be undone."
        onConfirm={confirmDelete}
        onCancel={() => setConfirmId(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Create property" : "Edit property"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <PropertyFields form={form} setForm={setForm} />
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeEditor}>Cancel</Button>
              <Button
                type="submit"
                disabled={creating || updating}
                aria-label={editing === "new" ? "Create Property" : "Save Property"}
              >
                {creating || updating ? "Saving..." : editing === "new" ? "Create Property" : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      </RoleGate>
    </div>
  );
}
