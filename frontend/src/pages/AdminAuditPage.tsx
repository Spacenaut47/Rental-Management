import { useState } from "react";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import UserAvatar from "../components/ui/UserAvatar";
import PaginationControls from "./PaginationControls";
import SortFields, { type SortValue } from "../components/ui/SortFields";
import RoleGate from "../features/auth/RoleGate";
import { useListAuditQuery } from "../services/endpoints/adminApi";
import { useAppDispatch } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import { getErrorMessage } from "../lib/errors";
import useDownloadCsv from "../hooks/useDownloadCsv";
import useListState from "../hooks/useListState";

const sortOptions = [
  { value: "atUtc", label: "Created" },
  { value: "actor", label: "Actor" },
  { value: "action", label: "Action" },
  { value: "entityName", label: "Entity" },
] as const;

const defaultSort: SortValue = { sortBy: "atUtc", sortDir: "desc" };
const pageSize = 20;

type AuditFilters = { entity?: string };
const defaultFilters: AuditFilters = { entity: undefined };

export default function AdminAuditPage() {
  const dispatch = useAppDispatch();
  const { search, sortBy, sortDir, filters, setPage, applyFilters, clearFilters, listParams } =
    useListState<AuditFilters>({ pageSize, ...defaultSort, filters: defaultFilters });
  const [draftEntity, setDraftEntity] = useState(filters.entity ?? "");
  const [draftSearch, setDraftSearch] = useState(search);
  const [draftSort, setDraftSort] = useState<SortValue>({ sortBy, sortDir });
  const [filterOpen, setFilterOpen] = useState(false);
  const { data, isLoading, isError } = useListAuditQuery(listParams);
  const downloadCsv = useDownloadCsv();

  const entries = data?.items ?? [];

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
      <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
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

        {!data ? (
          <p className={isError ? "state-error" : isLoading ? "state-loading" : "state-empty"}>
            {isLoading ? "Loading…" : isError ? "Failed to load audit." : "No audit entries."}
          </p>
        ) : (
          <>
            <div className="panel">
              <div className="panel-title">
                <span>Audit entries</span>
                <span aria-hidden="true" className="sort-hint text-muted">
                  {sortBy === "atUtc" && sortDir === "desc" ? "Newest first" : "Custom order"}
                </span>
              </div>
              <div className="border-b border-line px-5 py-3 text-sm text-muted">
                Total: {data.total}
              </div>
              <ul className="list">
                {entries.length === 0 ? (
                  <li className="px-5 py-4 text-sm text-muted">No audit entries.</li>
                ) : (
                  entries.map((entry) => (
                    <li key={entry.id} className="list-row">
                      <div className="min-w-0 flex-1">
                        <div className="row-title">
                          {entry.action} • {entry.entityName}
                          {entry.entityId ? ` #${entry.entityId}` : ""}
                        </div>
                        <div className="row-meta flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          <span>{new Date(entry.atUtc).toLocaleString()} • by</span>
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <UserAvatar name={entry.actor} seed={entry.actor} size="sm" />
                            <span className="font-medium text-ink-soft">{entry.actor}</span>
                          </span>
                          {entry.details ? <span>• {entry.details}</span> : null}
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
