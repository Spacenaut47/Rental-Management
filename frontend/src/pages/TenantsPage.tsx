import { useState } from "react";
import {
  useListTenantsQuery,
  useCreateTenantMutation,
  useUpdateTenantMutation,
  useDeleteTenantMutation,
} from "../services/endpoints/tenantsApi";
import type { Tenant, TenantCreate } from "../services/endpoints/tenantsApi";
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

const emptyForm: TenantCreate = { firstName: "", lastName: "", email: "", phone: "" };

const sortOptions = [
  { value: "createdAt", label: "Created" },
  { value: "lastName", label: "Last name" },
  { value: "firstName", label: "First name" },
  { value: "email", label: "Email" },
] as const;

const defaultSort: SortValue = { sortBy: "createdAt", sortDir: "desc" };
const pageSize = 20;

function TenantFields({
  form,
  setForm,
}: {
  form: TenantCreate;
  setForm: (next: TenantCreate) => void;
}) {
  const update = (key: keyof TenantCreate, value: string) => setForm({ ...form, [key]: value });

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="field">
        <label htmlFor="tenant-firstname" className="field-label">First Name</label>
        <input id="tenant-firstname" className="field-input" value={form.firstName} onChange={(e) => update("firstName", e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="tenant-lastname" className="field-label">Last Name</label>
        <input id="tenant-lastname" className="field-input" value={form.lastName} onChange={(e) => update("lastName", e.target.value)} required />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="tenant-email" className="field-label">Email</label>
        <input id="tenant-email" className="field-input" type="email" value={form.email} onChange={(e) => update("email", e.target.value)} required />
      </div>
      <div className="col-span-2 field">
        <label htmlFor="tenant-phone" className="field-label">Phone (optional)</label>
        <input id="tenant-phone" className="field-input" value={form.phone ?? ""} onChange={(e) => update("phone", e.target.value)} />
      </div>
    </div>
  );
}

export default function TenantsPage() {
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [sort, setSort] = useState<SortValue>(defaultSort);
  const [draftSort, setDraftSort] = useState<SortValue>(defaultSort);
  const [filterOpen, setFilterOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const { data, isLoading, isError } = useListTenantsQuery({
    page,
    pageSize,
    search: search || undefined,
    sortBy: sort.sortBy,
    sortDir: sort.sortDir,
  });
  const [createTenant, { isLoading: creating }] = useCreateTenantMutation();
  const [updateTenant, { isLoading: updating }] = useUpdateTenantMutation();
  const [deleteTenant] = useDeleteTenantMutation();
  const { dismiss, isDismissed } = useDismissedIds();

  const tenants = (data?.items ?? []).filter((tenant) => !isDismissed(tenant.id));

  const [editing, setEditing] = useState<Tenant | "new" | null>(null);
  const [form, setForm] = useState<TenantCreate>(emptyForm);
  const [error, setError] = useState("");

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

  const openCreate = () => {
    setForm(emptyForm);
    setError("");
    setEditing("new");
  };

  const openEdit = (tenant: Tenant) => {
    const { firstName, lastName, email, phone } = tenant;
    setForm({ firstName, lastName, email, phone: phone ?? "" });
    setError("");
    setEditing(tenant);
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
        await createTenant(form).unwrap();
        dispatch(toastAdded("Tenant created", "success"));
      } else if (editing) {
        await updateTenant({ id: editing.id, body: form }).unwrap();
        dispatch(toastAdded("Tenant saved", "success"));
      }
      closeEditor();
    } catch (err) {
      setError(getErrorMessage(err, "Failed to save tenant."));
    }
  };

  const confirmDelete = async () => {
    const id = confirmId;
    setConfirmId(null);
    if (id === null) return;
    try {
      await deleteTenant(id).unwrap();
      dismiss(id);
      dispatch(toastAdded("Tenant deleted", "success"));
    } catch (err) {
      dispatch(toastAdded(getErrorMessage(err, "Failed to delete tenant."), "error"));
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar
        title="Tenants"
        filterLabel="Filter tenants"
        onFilter={openFilter}
        addLabel="Tenant"
        onAdd={openCreate}
      />

      <div className="panel">
        <h2 className="panel-title">
          <span>Tenants List</span>
          <span aria-hidden="true" className="sort-hint">
            {sort.sortBy === "createdAt" && sort.sortDir === "desc" ? "Newest first" : "Custom order"}
          </span>
        </h2>
        {isLoading ? (
          <p className="state-loading">Loading…</p>
        ) : isError ? (
          <p className="state-error">Failed to load tenants.</p>
        ) : (
          <ul className="list">
            {tenants.map((tenant) => (
              <li key={tenant.id} className="list-row">
                <button
                  type="button"
                  aria-label={`Edit tenant ${tenant.firstName} ${tenant.lastName}`}
                  onClick={() => openEdit(tenant)}
                  className="list-row-start"
                >
                  <div className="row-title">Tenant #{tenant.id} — {tenant.firstName} {tenant.lastName}</div>
                  <div className="row-meta">{tenant.email} {tenant.phone ? `• ${tenant.phone}` : ""}</div>
                </button>
                <RoleGate allow={["Admin"]}>
                  <button
                    aria-label={`Delete tenant ${tenant.firstName} ${tenant.lastName}`}
                    onClick={() => setConfirmId(tenant.id)}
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

      <Modal open={filterOpen} title="Filter tenants" onClose={() => setFilterOpen(false)}>
        <form onSubmit={(event) => { event.preventDefault(); applyFilter(); }}>
          <div className="field">
            <label htmlFor="tenant-search" className="field-label">Search (name or email)</label>
            <input
              id="tenant-search"
              className="field-input"
              placeholder="e.g., John or john@demo.com"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
            />
          </div>
          <div className="mt-3">
            <SortFields options={sortOptions} value={draftSort} onChange={setDraftSort} />
          </div>
          <div className="form-actions">
            <Button variant="secondary" type="button" onClick={clearFilter}>Clear</Button>
            <Button type="submit" aria-label="Search tenants">Apply</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmId !== null}
        title="Delete tenant"
        message="This tenant will be permanently removed. This action cannot be undone."
        onConfirm={confirmDelete}
        onCancel={() => setConfirmId(null)}
      />

      <RoleGate allow={["Admin", "Manager"]}>
        <Modal
          open={editing !== null}
          title={editing === "new" ? "Create tenant" : "Edit tenant"}
          onClose={closeEditor}
        >
          <form onSubmit={submit}>
            <TenantFields form={form} setForm={setForm} />
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
            <div className="form-actions">
              <Button variant="secondary" type="button" onClick={closeEditor}>Cancel</Button>
              <Button
                type="submit"
                disabled={creating || updating}
                aria-label={editing === "new" ? "Create Tenant" : "Save Tenant"}
              >
                {creating || updating ? "Saving..." : editing === "new" ? "Create Tenant" : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      </RoleGate>
    </div>
  );
}
