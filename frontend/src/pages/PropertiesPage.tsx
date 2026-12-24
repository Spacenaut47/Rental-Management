import { useEffect, useState } from "react";
import HubLink from "../components/hub/HubLink";
import { LayoutGrid, List as ListIcon } from "lucide-react";
import {
  useListPropertiesQuery,
  useGetPropertyQuery,
  useCreatePropertyMutation,
  useUpdatePropertyMutation,
  useDeletePropertyMutation,
} from "../services/endpoints/propertiesApi";
import { useListUnitsQuery } from "../services/endpoints/unitsApi";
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
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import PageToolbar from "../components/ui/PageToolbar";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import PropertyCardGrid from "../components/properties/PropertyCardGrid";
import PaginationControls from "./PaginationControls";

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

const defaultSort = { sortBy: "createdAt", sortDir: "desc" } as const;
const pageSize = 20;
const PROPERTY_VIEW_STORAGE_KEY = "rm_properties_view";

type PropertyView = "table" | "grid";

function readPropertyView(): PropertyView {
  try {
    return window.localStorage.getItem(PROPERTY_VIEW_STORAGE_KEY) === "grid" ? "grid" : "table";
  } catch {
    return "table";
  }
}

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
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Property | "new" | null>(null);
  const [form, setForm] = useState<PropertyCreate>(emptyForm);
  const [error, setError] = useState("");
  const [view, setView] = useState<PropertyView>(readPropertyView);

  useEffect(() => {
    try {
      window.localStorage.setItem(PROPERTY_VIEW_STORAGE_KEY, view);
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, [view]);

  const { data, isLoading, isError, refetch } = useListPropertiesQuery(listParams);
  const {
    data: unitsData,
    isLoading: unitsLoading,
    isError: unitsError,
    refetch: refetchUnits,
  } = useListUnitsQuery({ pageSize: 200 });
  const units = unitsData?.items ?? [];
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

  const clearAll = () => {
    clearFilters();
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

  const columns: DataTableColumn<Property>[] = [
    {
      id: "name",
      header: "Name",
      sortable: true,
      sortKey: "name",
      cell: (property) => (
        <div className="min-w-0">
          <HubLink
            entity="property"
            id={property.id}
            className="rounded-sm font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
          >
            {property.name}
          </HubLink>
          <p className="text-xs text-muted">{property.code ?? `Property #${property.id}`}</p>
        </div>
      ),
    },
    {
      id: "address",
      header: "Address",
      hideOnMobile: true,
      cell: (property) => (
        <span>
          {property.addressLine1}
          {property.addressLine2 ? `, ${property.addressLine2}` : ""}
        </span>
      ),
    },
    {
      id: "city",
      header: "City",
      sortable: true,
      sortKey: "city",
      hideOnMobile: true,
      cell: (property) => (
        <span>
          {property.city}, {property.state} {property.zip}
        </span>
      ),
    },
    {
      id: "country",
      header: "Country",
      hideOnMobile: true,
      cell: (property) => property.country,
    },
    {
      id: "createdAt",
      header: "Created",
      sortable: true,
      sortKey: "createdAt",
      hideOnMobile: true,
      cell: (property) => new Date(property.createdAt).toLocaleDateString(),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (property: Property) => (
              <div className="flex flex-wrap justify-end gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit property ${property.name}`}
                  onClick={() => openEdit(property)}
                >
                  Edit
                </Button>
                <RoleGate allow={["Admin"]}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete property ${property.name}`}
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => setPendingDelete({ kind: "single", id: property.id })}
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
        title="Properties"
        addLabel={canManage ? "Property" : undefined}
        onAdd={canManage ? openCreate : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              value={view}
              onValueChange={(next) => {
                if (next === "table" || next === "grid") setView(next);
              }}
              aria-label="Properties view"
            >
              <ToggleGroupItem value="table" aria-label="Table">
                <ListIcon className="h-4 w-4" aria-hidden="true" />
                <span>Table</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="grid" aria-label="Grid">
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                <span>Grid</span>
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              type="button"
              variant="secondary"
              aria-label="Export properties CSV"
              onClick={exportCsv}
            >
              Export properties CSV
            </Button>
          </div>
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Name, city, state or address"
        onClearAll={clearAll}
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

      {view === "grid" ? (
        <PropertyCardGrid
          properties={properties}
          units={units}
          canManage={canManage}
          canDelete={canDelete}
          selected={selected}
          onToggleSelect={toggle}
          onEdit={openEdit}
          onDelete={(property) => setPendingDelete({ kind: "single", id: property.id })}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          unitsLoading={unitsLoading}
          unitsError={unitsError}
          onRetryUnits={() => void refetchUnits()}
          emptyTitle="No properties found"
          emptyDescription={
            search
              ? "Try a different search term or clear the filters."
              : "Add a property to get started."
          }
          emptyActionLabel={canManage ? "Add your first property" : undefined}
          onEmptyAction={canManage ? openCreate : undefined}
        />
      ) : (
        <DataTable
          title="Properties List"
          tableLabel="Properties"
          columns={columns}
          data={properties}
          sort={{ sortBy, sortDir }}
          onSortChange={(next) => applyFilters(next)}
          selection={
            canDelete
              ? {
                  selected,
                  onToggle: toggle,
                  getRowLabel: (property) => `Select property ${property.name}`,
                }
              : undefined
          }
          isLoading={isLoading}
          isError={isError}
          errorMessage="Failed to load properties."
          onRetry={() => void refetch()}
          emptyTitle="No properties found"
          emptyDescription={
            search
              ? "Try a different search term or clear the filters."
              : "Add a property to get started."
          }
          emptyActionLabel={canManage ? "Add your first property" : undefined}
          onEmptyAction={canManage ? openCreate : undefined}
        />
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

      <RoleGate allow={["Admin", "Manager"]}>
        <FormSheet
          open={editing !== null}
          title={editing === "new" ? "Create property" : "Edit property"}
          description="Property details"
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
        </FormSheet>
      </RoleGate>
    </div>
  );
}
