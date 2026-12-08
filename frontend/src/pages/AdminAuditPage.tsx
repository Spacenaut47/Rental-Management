import { useState } from "react";
import Button from "../components/ui/Button";
import BulkActionBar from "../components/ui/BulkActionBar";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import PaginationControls from "./PaginationControls";
import SortFields, { type SortValue } from "../components/ui/SortFields";
import RoleGate from "../features/auth/RoleGate";
import { useListAuditQuery } from "../services/endpoints/adminApi";
import { useAppDispatch } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import { getErrorMessage } from "../lib/errors";
import useDownloadCsv from "../hooks/useDownloadCsv";
import useListState from "../hooks/useListState";
import { useSelection } from "../hooks/useSelection";

const sortOptions = [
  { value: "atUtc", label: "Created" },
  { value: "actor", label: "Actor" },
  { value: "action", label: "Action" },
  { value: "entityName", label: "Entity" },
] as const;

const defaultSort: SortValue = { sortBy: "atUtc", sortDir: "desc" };
const pageSize = 20;

type AuditFilters = { entity?: string };
const defaultFilters: AuditFilters = {};

export default function AdminAuditPage() {
  const dispatch = useAppDispatch();
  const { search, sortBy, sortDir, filters, setPage, applyFilters, clearFilters, listParams } =
    useListState<AuditFilters>({ pageSize, ...defaultSort, filters: defaultFilters });
  const [draftEntity, setDraftEntity] = useState(filters.entity ?? "");
  const [draftSearch, setDraftSearch] = useState(search);
  const [draftSort, setDraftSort] = useState<SortValue>({ sortBy, sortDir });
  const [filterOpen, setFilterOpen] = useState(false);
  const { data, isLoading, isError } = useListAuditQuery(listParams);
  const { selected, toggle, selectAll, clear } = useSelection();
  const downloadCsv = useDownloadCsv();

  const entries = data?.items ?? [];
  const allSelected = entries.length > 0 && entries.every((entry) => selected.has(entry.id));

  const openFilter = () => {
    setDraftEntity(filters.entity ?? "");
    setDraftSearch(search);
    setDraftSort({ sortBy, sortDir });
    setFilterOpen(true);
  };

  const applyFilter = () => {
    applyFilters({
      search: draftSearch.trim(),
      sortBy: draftSort.sortBy,
      sortDir: draftSort.sortDir,
      filters: { entity: draftEntity.trim() || undefined },
    });
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraftEntity("");
    setDraftSearch("");
    setDraftSort(defaultSort);
    clearFilters();
    setFilterOpen(false);
  };

  const exportCsv = () => {
    void downloadCsv("audit", { ...listParams }, "audit").catch((err) => {
      dispatch(toastAdded(getErrorMessage(err, "Failed to export audit CSV."), "error"));
    });
  };

  return (
    <RoleGate allow={["Admin"]}>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <PageToolbar
          title="Admin • Audit"
          filterLabel="Filter audit entries"
          onFilter={openFilter}
          actions={
            <Button
              type="button"
              variant="secondary"
              aria-label="Export audit CSV"
              onClick={exportCsv}
            >
              Export audit CSV
            </Button>
          }
        />

        <BulkActionBar
          selectedCount={selected.size}
          allSelected={allSelected}
          onToggleAll={() => (allSelected ? clear() : selectAll(entries.map((entry) => entry.id)))}
          onClear={clear}
        />

        {!data ? (
          <p className={isError ? "state-error" : "state-loading"}>
            {isLoading ? "Loading…" : isError ? "Failed to load audit." : "No audit entries."}
          </p>
        ) : (
          <>
            <div className="panel">
              <div className="panel-title">
                <span>Audit entries</span>
                <span aria-hidden="true" className="sort-hint text-slate-500">
                  Newest first
                </span>
              </div>
              <div className="border-b border-line px-5 py-3 text-sm text-slate-500">
                Total: {data.total}
              </div>
              <ul className="list">
                {entries.length === 0 ? (
                  <li className="px-5 py-4 text-sm text-slate-500">No audit entries.</li>
                ) : (
                  entries.map((entry) => (
                    <li key={entry.id} className="list-row">
                      <input
                        type="checkbox"
                        aria-label={`Select audit entry ${entry.id}`}
                        checked={selected.has(entry.id)}
                        onChange={() => toggle(entry.id)}
                        className="shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="row-title">
                          {entry.action} • {entry.entityName}
                          {entry.entityId ? ` #${entry.entityId}` : ""}
                        </div>
                        <div className="row-meta">
                          {new Date(entry.atUtc).toLocaleString()} • by {entry.actor}
                          {entry.details ? ` • ${entry.details}` : ""}
                        </div>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </div>

            <PaginationControls
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={setPage}
            />
          </>
        )}

        <Modal open={filterOpen} title="Filter audit entries" onClose={() => setFilterOpen(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              applyFilter();
            }}
          >
            <div className="field">
              <label htmlFor="audit-entity" className="field-label">
                Entity
              </label>
              <input
                id="audit-entity"
                className="field-input"
                placeholder="e.g., Lease"
                value={draftEntity}
                onChange={(event) => setDraftEntity(event.target.value)}
              />
            </div>
            <div className="mt-3 field">
              <label htmlFor="audit-search" className="field-label">
                Search
              </label>
              <input
                id="audit-search"
                className="field-input"
                placeholder="Actor, action or details"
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
              <Button type="submit" aria-label="Apply audit filter">
                Apply
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </RoleGate>
  );
}
