import { useEffect, useState } from "react";
import { LayoutGrid, List as ListIcon } from "lucide-react";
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
import { useListTenantsQuery } from "../services/endpoints/tenantsApi";
import {
  maintenanceApi,
  useListMaintenanceQuery,
  type MaintenanceItem,
} from "../services/endpoints/maintenanceApi";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import { formatCurrency } from "../lib/currency";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar, { FilterSelect } from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import PageToolbar from "../components/ui/PageToolbar";
import { ToggleGroup, ToggleGroupItem } from "../components/ui/toggle-group";
import UnitAvailabilityGrid from "../components/units/UnitAvailabilityGrid";
import PaginationControls from "./PaginationControls";
import { Badge } from "../components/ui/badge";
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
};

const defaultSort = { sortBy: "id", sortDir: "desc" } as const;
const pageSize = 20;

type UnitFilters = { propertyId?: number };
const defaultFilters: UnitFilters = { propertyId: undefined };
const UNIT_VIEW_STORAGE_KEY = "rm_units_view";

type UnitView = "table" | "grid";

function readUnitView(): UnitView {
  try {
    return window.localStorage.getItem(UNIT_VIEW_STORAGE_KEY) === "grid" ? "grid" : "table";
  } catch {
    return "table";
  }
}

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
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "single"; id: number } | { kind: "bulk"; ids: number[] } | null
  >(null);
  const [editing, setEditing] = useState<Unit | "new" | null>(null);
  const [view, setView] = useState<UnitView>(readUnitView);
  const [form, setForm] = useState<UnitUpdate>(emptyForm);
  const [error, setError] = useState("");

  const { data, isLoading, isError, refetch } = useListUnitsQuery(listParams);
  const { data: leasesData } = useListLeasesQuery({ pageSize: 200, active: true });
  const { data: propsData } = useListPropertiesQuery({ pageSize: 200 });
  const { data: tenantsData } = useListTenantsQuery({ pageSize: 200 }, { skip: view !== "grid" });
  const {
    data: maintenanceData,
    isLoading: maintenanceLoading,
    isFetching: maintenanceFetching,
    isError: maintenanceError,
    refetch: refetchMaintenance,
  } = useListMaintenanceQuery(
    { pageSize: 200, propertyId: filters.propertyId },
    { skip: view !== "grid" },
  );
  const [extraMaintenanceState, setExtraMaintenanceState] = useState<{
    key: string;
    items: MaintenanceItem[];
    loading: boolean;
    error: boolean;
  }>({ key: "", items: [], loading: false, error: false });
  const [maintenanceRetryNonce, setMaintenanceRetryNonce] = useState(0);

  const maintenanceScopeKey = `${view}:${filters.propertyId ?? "all"}:${maintenanceData?.total ?? 0}:${maintenanceRetryNonce}`;
  const needsExtraMaintenancePages = Boolean(
    view === "grid" && maintenanceData && maintenanceData.total > maintenanceData.items.length,
  );

  useEffect(() => {
    if (!needsExtraMaintenancePages || !maintenanceData) return;
    let cancelled = false;
    const totalPages = Math.ceil(maintenanceData.total / 200);

    void Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) =>
        dispatch(
          maintenanceApi.endpoints.listMaintenance.initiate(
            { page: index + 2, pageSize: 200, propertyId: filters.propertyId },
            { forceRefetch: maintenanceRetryNonce > 0 },
          ),
        ).unwrap(),
      ),
    )
      .then((results) => {
        if (cancelled) return;
        setExtraMaintenanceState({
          key: maintenanceScopeKey,
          items: results.flatMap((pageResult) => pageResult.items),
          loading: false,
          error: false,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setExtraMaintenanceState({
          key: maintenanceScopeKey,
          items: [],
          loading: false,
          error: true,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    dispatch,
    filters.propertyId,
    maintenanceData,
    maintenanceRetryNonce,
    maintenanceScopeKey,
    needsExtraMaintenancePages,
  ]);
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
  const tenants = tenantsData?.items ?? [];
  const extraMaintenanceItems =
    extraMaintenanceState.key === maintenanceScopeKey ? extraMaintenanceState.items : [];
  const extraMaintenanceLoading =
    needsExtraMaintenancePages &&
    (extraMaintenanceState.key !== maintenanceScopeKey || extraMaintenanceState.loading);
  const extraMaintenanceError =
    needsExtraMaintenancePages &&
    extraMaintenanceState.key === maintenanceScopeKey &&
    extraMaintenanceState.error;

  const allMaintenanceItems = [...(maintenanceData?.items ?? []), ...extraMaintenanceItems];
  const maintenanceUnitIds = new Set(
    allMaintenanceItems
      .filter((item) => item.unitId != null && item.status !== 4 && item.status !== 5)
      .map((item) => item.unitId as number),
  );
  const gridLoading =
    isLoading ||
    (view === "grid" &&
      (maintenanceLoading || extraMaintenanceLoading || (maintenanceFetching && !maintenanceData)));
  const gridError = isError || (view === "grid" && (maintenanceError || extraMaintenanceError));
  const retryGrid = () => {
    if (isError) void refetch();
    if (maintenanceError) void refetchMaintenance();
    if (extraMaintenanceError) setMaintenanceRetryNonce((n) => n + 1);
  };
  const unitsWithOccupancy = units.map((unit) => {
    const isOccupied =
      unit.isOccupied || leases.some((lease) => lease.unitId === unit.id && lease.isActive);
    return {
      ...unit,
      isOccupied,
      status: isOccupied
        ? ("Occupied" as const)
        : maintenanceUnitIds.has(unit.id)
          ? ("Maintenance" as const)
          : ("Vacant" as const),
    };
  });

  const propertyLabel = (propertyId: number) => {
    const property = properties.find((item) => item.id === propertyId);
    return property ? `#${propertyId} — ${property.name}` : `#${propertyId}`;
  };

  const clearAll = () => {
    clearFilters();
  };

  const changeView = (value: string) => {
    if (value !== "table" && value !== "grid") return;
    setView(value);
    try {
      window.localStorage.setItem(UNIT_VIEW_STORAGE_KEY, value);
    } catch {
      // Storage may be unavailable in private browsing or tests.
    }
  };

  const openCreate = () => {
    setForm({ ...emptyForm, propertyId: properties[0]?.id || 0 });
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
        await updateUnit({
          id: editing.id,
          body: { ...body, concurrencyStamp: editing.concurrencyStamp },
        }).unwrap();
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

  const columns: DataTableColumn<Unit>[] = [
    {
      id: "id",
      header: "ID",
      sortable: true,
      sortKey: "id",
      hideOnMobile: true,
      cell: (unit) => `#${unit.id}`,
    },
    {
      id: "unitNumber",
      header: "Unit",
      sortable: true,
      sortKey: "unitNumber",
      cell: (unit) => (
        <div className="min-w-0">
          <p className="font-medium text-ink">
            Unit #{unit.id} — {unit.unitNumber}
          </p>
          <p className="text-xs text-muted">
            {unit.code ? `${unit.code} · ` : ""}
            {unit.propertyName ?? `Property #${unit.propertyId}`}
          </p>
        </div>
      ),
    },
    {
      id: "rent",
      header: "Rent",
      sortable: true,
      sortKey: "rent",
      align: "right",
      cell: (unit) => formatCurrency(unit.rent),
    },
    {
      id: "details",
      header: "Details",
      hideOnMobile: true,
      cell: (unit) => `${unit.bedrooms} br / ${unit.bathrooms} ba • ${unit.sizeSqFt} sqft`,
    },
    {
      id: "status",
      header: "Status",
      cell: (unit) => (
        <Badge variant={unit.isOccupied ? "success" : "secondary"}>
          {unit.isOccupied ? "Occupied" : "Vacant"}
        </Badge>
      ),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (unit: Unit) => (
              <div className="flex flex-wrap justify-end gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit unit ${unit.unitNumber}`}
                  onClick={() => openEdit(unit)}
                >
                  Edit
                </Button>
                <RoleGate allow={["Admin"]}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete unit ${unit.unitNumber}`}
                    className="text-danger hover:bg-danger-soft"
                    onClick={() => setPendingDelete({ kind: "single", id: unit.id })}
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
        title="Units"
        addLabel={canManage ? "Unit" : undefined}
        onAdd={canManage ? openCreate : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              value={view}
              onValueChange={changeView}
              aria-label="Units view"
              className="shrink-0"
            >
              <ToggleGroupItem value="table" title="Table view">
                <ListIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Table</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="grid" title="Grid view">
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Grid</span>
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              type="button"
              variant="secondary"
              aria-label="Export units CSV"
              onClick={exportCsv}
            >
              Export units CSV
            </Button>
          </div>
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Unit number"
        activeFilters={
          filters.propertyId !== undefined
            ? [
                {
                  key: "propertyId",
                  label: "Property",
                  value: propertyLabel(filters.propertyId),
                  onRemove: () => applyFilters({ filters: { propertyId: undefined } }),
                },
              ]
            : []
        }
        onClearAll={clearAll}
      >
        <FilterSelect
          label="Property"
          value={filters.propertyId !== undefined ? String(filters.propertyId) : "all"}
          onValueChange={(value) =>
            applyFilters({
              filters: { propertyId: value === "all" ? undefined : Number(value) },
            })
          }
          options={properties.map((property) => ({
            value: String(property.id),
            label: `#${property.id} — ${property.name}`,
          }))}
          allLabel="All properties"
        />
      </FilterBar>

      {view === "table" && canDelete ? (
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

      {view === "grid" ? (
        <UnitAvailabilityGrid
          units={unitsWithOccupancy}
          properties={properties}
          leases={leases}
          tenants={tenants}
          maintenanceUnitIds={maintenanceUnitIds}
          canEdit={canManage}
          onEdit={openEdit}
          onAdd={canManage ? openCreate : undefined}
          isLoading={gridLoading}
          isError={gridError}
          onRetry={retryGrid}
          errorMessage={
            isError ? "Failed to load units." : "Failed to load unit availability status."
          }
          emptyDescription={
            search || filters.propertyId !== undefined
              ? "Try different filters or clear them to see every unit."
              : "Add a unit to get started."
          }
        />
      ) : (
        <DataTable
          title="Units List"
          tableLabel="Units"
          columns={columns}
          data={unitsWithOccupancy}
          sort={{ sortBy, sortDir }}
          onSortChange={(next) => applyFilters(next)}
          selection={
            canDelete
              ? {
                  selected,
                  onToggle: toggle,
                  getRowLabel: (unit) => `Select unit ${unit.unitNumber}`,
                }
              : undefined
          }
          isLoading={isLoading}
          isError={isError}
          errorMessage="Failed to load units."
          onRetry={() => void refetch()}
          emptyTitle="No units found"
          emptyDescription={
            search || filters.propertyId !== undefined
              ? "Try different filters or clear them to see every unit."
              : "Add a unit to get started."
          }
          emptyActionLabel={canManage ? "Add your first unit" : undefined}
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
          title={editing === "new" ? "Create unit" : "Edit unit"}
          description="Unit details"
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
        </FormSheet>
      </RoleGate>
    </div>
  );
}
