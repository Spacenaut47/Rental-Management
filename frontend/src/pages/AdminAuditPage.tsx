import { useState } from "react";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import PageToolbar from "../components/ui/PageToolbar";
import Pagination from "../components/ui/Pagination";
import SortFields, { type SortValue } from "../components/ui/SortFields";
import RoleGate from "../features/auth/RoleGate";
import { useListAuditQuery } from "../services/endpoints/adminApi";

const sortOptions = [
  { value: "atUtc", label: "Created" },
  { value: "actor", label: "Actor" },
  { value: "action", label: "Action" },
  { value: "entityName", label: "Entity" },
] as const;

const defaultSort: SortValue = { sortBy: "atUtc", sortDir: "desc" };
const pageSize = 20;

export default function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortValue>(defaultSort);
  const [draftEntity, setDraftEntity] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [draftSort, setDraftSort] = useState<SortValue>(defaultSort);
  const [filterOpen, setFilterOpen] = useState(false);

  const { data, isLoading, isError } = useListAuditQuery({
    page,
    pageSize,
    entity: entity || undefined,
    search: search || undefined,
    sortBy: sort.sortBy,
    sortDir: sort.sortDir,
  });

  const openFilter = () => {
    setDraftEntity(entity);
    setDraftSearch(search);
    setDraftSort(sort);
    setFilterOpen(true);
  };

  const applyFilter = () => {
    setEntity(draftEntity.trim());
    setSearch(draftSearch.trim());
    setSort(draftSort);
    setPage(1);
    setFilterOpen(false);
  };

  const clearFilter = () => {
    setDraftEntity("");
    setDraftSearch("");
    setDraftSort(defaultSort);
    setEntity("");
    setSearch("");
    setSort(defaultSort);
    setPage(1);
    setFilterOpen(false);
  };

  return (
    <RoleGate allow={["Admin"]}>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <PageToolbar title="Admin • Audit" filterLabel="Filter audit entries" onFilter={openFilter} />

        {!data ? (
          <p className={isError ? "state-error" : "state-loading"}>
            {isLoading ? "Loading…" : isError ? "Failed to load audit." : "No audit entries."}
          </p>
        ) : (
          <>
            <div className="panel">
              <div className="panel-title">
                <span>Audit entries</span>
                <span aria-hidden="true" className="sort-hint">Newest first</span>
              </div>
              <div className="border-b border-line px-5 py-3 text-sm text-slate-500">Total: {data.total}</div>
              <ul className="list">
                {data.items.map((entry) => (
                  <li key={entry.id} className="list-row">
                    <div>
                      <div className="row-title">{entry.action} • {entry.entityName}{entry.entityId ? ` #${entry.entityId}` : ""}</div>
                      <div className="row-meta">
                        {new Date(entry.atUtc).toLocaleString()} • by {entry.actor}{entry.details ? ` • ${entry.details}` : ""}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={setPage}
            />
          </>
        )}

        <Modal open={filterOpen} title="Filter audit entries" onClose={() => setFilterOpen(false)}>
          <form onSubmit={(event) => { event.preventDefault(); applyFilter(); }}>
            <div className="field">
              <label htmlFor="audit-entity" className="field-label">Entity</label>
              <input
                id="audit-entity"
                className="field-input"
                placeholder="e.g., Lease"
                value={draftEntity}
                onChange={(event) => setDraftEntity(event.target.value)}
              />
            </div>
            <div className="mt-3 field">
              <label htmlFor="audit-search" className="field-label">Search</label>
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
              <Button variant="secondary" type="button" onClick={clearFilter}>Clear</Button>
              <Button type="submit" aria-label="Apply audit filter">Apply</Button>
            </div>
          </form>
        </Modal>
      </div>
    </RoleGate>
  );
}
