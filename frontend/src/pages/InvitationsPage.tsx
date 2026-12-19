import { useMemo, useRef, useState } from "react";
import Button from "../components/ui/Button";
import UserAvatar from "../components/ui/UserAvatar";
import DataTable, { type DataTableColumn } from "../components/ui/DataTable";
import FilterBar, { FilterSelect, type ActiveFilterChip } from "../components/ui/FilterBar";
import FormSheet from "../components/ui/FormSheet";
import PageToolbar from "../components/ui/PageToolbar";
import { Badge } from "../components/ui/badge";
import PaginationControls from "./PaginationControls";
import { useAppDispatch } from "../app/hooks";
import { toastAdded } from "../features/toasts/toastSlice";
import useListState from "../hooks/useListState";
import { formatUtcDate } from "../lib/dates";
import { getErrorMessage } from "../lib/errors";
import { useListTenantsQuery } from "../services/endpoints/tenantsApi";
import {
  useCreateTenantInvitationMutation,
  useListTenantInvitationsQuery,
  useResendTenantInvitationMutation,
  useRevokeTenantInvitationMutation,
} from "../services/endpoints/tenantInvitationsApi";
import type {
  TenantInvitation,
  TenantInvitationCreated,
} from "../services/endpoints/tenantInvitationsApi";

type InvitationFilterState = {
  status?: string;
};

const defaultFilters: InvitationFilterState = { status: undefined };
const pageSize = 20;

const statusMeta: Record<
  string,
  { label: string; variant: "warning" | "success" | "destructive" | "secondary" }
> = {
  Pending: { label: "Pending", variant: "warning" },
  Accepted: { label: "Accepted", variant: "success" },
  Expired: { label: "Expired", variant: "destructive" },
  Revoked: { label: "Revoked", variant: "secondary" },
};

const statusOptions = [
  { value: "Pending", label: "Pending" },
  { value: "Accepted", label: "Accepted" },
  { value: "Expired", label: "Expired" },
  { value: "Revoked", label: "Revoked" },
];

function statusLabel(status: string): string {
  return statusMeta[status]?.label ?? status;
}

function statusVariant(status: string): "warning" | "success" | "destructive" | "secondary" {
  return statusMeta[status]?.variant ?? "secondary";
}

export default function InvitationsPage() {
  const dispatch = useAppDispatch();
  const { page, search, filters, setPage, applyFilters, clearFilters } =
    useListState<InvitationFilterState>({
      pageSize,
      sortBy: "createdAtUtc",
      sortDir: "desc",
      filters: defaultFilters,
    });
  const [createOpen, setCreateOpen] = useState(false);
  const [tenantId, setTenantId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<TenantInvitationCreated | null>(null);
  const [copied, setCopied] = useState(false);

  const createSessionRef = useRef(0);
  const tenants = useListTenantsQuery({ pageSize: 100, sortBy: "lastName", sortDir: "asc" });
  const hasStatusFilter = Boolean(filters.status);
  const invitations = useListTenantInvitationsQuery({
    page: hasStatusFilter ? 1 : page,
    pageSize: hasStatusFilter ? 100 : pageSize,
    search: search.trim() || undefined,
  });
  const [createInvitation, createState] = useCreateTenantInvitationMutation();
  const [resendInvitation, resendState] = useResendTenantInvitationMutation();
  const [revokeInvitation, revokeState] = useRevokeTenantInvitationMutation();

  const tenantOptions = useMemo(() => tenants.data?.items ?? [], [tenants.data]);
  const allItems = invitations.data?.items ?? [];
  const filteredItems = filters.status
    ? allItems.filter((invitation) => invitation.status === filters.status)
    : allItems;
  const items = hasStatusFilter
    ? filteredItems.slice((page - 1) * pageSize, page * pageSize)
    : filteredItems;
  const totalInvitations = hasStatusFilter ? filteredItems.length : (invitations.data?.total ?? 0);

  const showCreated = (invitation: TenantInvitationCreated, message: string) => {
    setCreated(invitation);
    setCopied(false);
    setNotice(message);
  };

  const openCreate = () => {
    createSessionRef.current += 1;
    setTenantId("");
    createState.reset();
    setCreateOpen(true);
  };

  const closeCreate = () => {
    createSessionRef.current += 1;
    setCreateOpen(false);
    setTenantId("");
    createState.reset();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    if (!tenantId) return;
    const session = createSessionRef.current;

    try {
      const invitation = await createInvitation({ tenantId: Number(tenantId) }).unwrap();
      if (createSessionRef.current !== session) return;
      setCreateOpen(false);
      showCreated(invitation, "Invitation created.");
      setTenantId("");
    } catch {
      // Mutation state renders the error inside the create sheet.
    }
  };

  const resend = async (id: number) => {
    setNotice(null);
    try {
      const invitation = await resendInvitation(id).unwrap();
      createSessionRef.current += 1;
      createState.reset();
      setCreateOpen(false);
      showCreated(invitation, "Invitation reissued. The previous link no longer works.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const revoke = async (id: number) => {
    setNotice(null);
    setCreated(null);
    try {
      await revokeInvitation(id).unwrap();
      setNotice("Invitation revoked.");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const copyLink = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.acceptUrl);
      setCopied(true);
      dispatch(toastAdded("Invite link copied to clipboard.", "success"));
    } catch {
      setCopied(false);
      setNotice("Copy failed. Select the link and copy it manually.");
    }
  };

  const createErrorMessage = createState.error
    ? getErrorMessage(createState.error, "The invitation action failed.")
    : null;
  const rowError = resendState.error ?? revokeState.error ?? null;
  const selectedTenant = tenantOptions.find((tenant) => String(tenant.id) === tenantId);
  const hasDuplicateError = Boolean(createErrorMessage?.includes("already pending"));
  const duplicateLookup = useListTenantInvitationsQuery(
    { tenantId: selectedTenant?.id, pageSize: 20 },
    { skip: !createOpen || !hasDuplicateError || !selectedTenant },
  );
  const pendingDuplicate =
    hasDuplicateError && selectedTenant
      ? (duplicateLookup.data?.items ?? allItems).find(
          (invitation) =>
            invitation.status === "Pending" &&
            invitation.email.toLowerCase() === selectedTenant.email.toLowerCase(),
        )
      : undefined;

  const activeFilters: ActiveFilterChip[] = [];
  if (filters.status) {
    activeFilters.push({
      key: "status",
      label: "Status",
      value: statusLabel(filters.status),
      onRemove: () => applyFilters({ filters: { status: undefined } }),
    });
  }

  const clearAll = () => clearFilters();

  const columns: DataTableColumn<TenantInvitation>[] = [
    {
      id: "tenant",
      header: "Tenant",
      cell: (invitation) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar name={invitation.email} seed={invitation.email} size="sm" />
          <span className="font-medium break-all text-ink">{invitation.email}</span>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (invitation) => (
        <Badge variant={statusVariant(invitation.status)}>{statusLabel(invitation.status)}</Badge>
      ),
    },
    {
      id: "created",
      header: "Created",
      hideOnMobile: true,
      cell: (invitation) => formatUtcDate(invitation.createdAtUtc),
    },
    {
      id: "expires",
      header: "Expires",
      hideOnMobile: true,
      cell: (invitation) => formatUtcDate(invitation.expiresAtUtc),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (invitation) =>
        invitation.status === "Accepted" ? (
          <span className="text-xs text-muted">Account linked</span>
        ) : (
          <div className="flex flex-wrap justify-end gap-1">
            {invitation.status !== "Revoked" ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Resend invitation for ${invitation.email}`}
                disabled={resendState.isLoading}
                onClick={() => void resend(invitation.id)}
              >
                Resend
              </Button>
            ) : null}
            {invitation.status !== "Revoked" ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-danger hover:bg-danger-soft"
                aria-label={`Revoke invitation for ${invitation.email}`}
                disabled={revokeState.isLoading}
                onClick={() => void revoke(invitation.id)}
              >
                Revoke
              </Button>
            ) : null}
          </div>
        ),
    },
  ];

  return (
    <div className="w-full px-4 py-6 sm:px-6 lg:px-8">
      <PageToolbar title="Tenant invitations" addLabel="Invitation" onAdd={openCreate} />
      <p className="-mt-4 mb-6 text-sm text-muted">
        Invite a tenant to create a portal account. Links are single-use and expire automatically.
      </p>

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => applyFilters({ search: value })}
        searchPlaceholder="Tenant email"
        activeFilters={activeFilters}
        onClearAll={clearAll}
      >
        <FilterSelect
          label="Status"
          value={filters.status ?? "all"}
          onValueChange={(value) =>
            applyFilters({ filters: { status: value === "all" ? undefined : value } })
          }
          options={statusOptions}
          allLabel="All statuses"
        />
      </FilterBar>

      {notice ? (
        <p
          role="status"
          className="mb-4 rounded-lg bg-success-soft px-3 py-2 text-sm text-success-dark"
        >
          {notice}
        </p>
      ) : null}

      {rowError ? (
        <p
          role="alert"
          className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
        >
          {getErrorMessage(rowError, "The invitation action failed.")}
        </p>
      ) : null}

      {created ? (
        <section
          className="panel mb-6 border-brand/30 bg-brand-soft/40"
          aria-labelledby="invitation-link-title"
        >
          <h2 id="invitation-link-title" className="panel-title">
            Invitation link for {created.email}
          </h2>
          <div className="space-y-3 p-5">
            <p className="text-sm text-ink-soft">
              Share this link with the tenant if email delivery is not configured. It expires{" "}
              {formatUtcDate(created.expiresAtUtc)}.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="field min-w-64 flex-1">
                <label htmlFor="invitation-link" className="field-label">
                  Invitation link
                </label>
                <input
                  id="invitation-link"
                  className="field-input"
                  value={created.acceptUrl}
                  readOnly
                  onFocus={(event) => event.target.select()}
                />
              </div>
              <Button type="button" variant="secondary" onClick={() => void copyLink()}>
                {copied ? "Copied" : "Copy Invite Link"}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      <DataTable
        title="Invitation history"
        tableLabel="Tenant invitations"
        columns={columns}
        data={items}
        isLoading={invitations.isLoading}
        isError={invitations.isError}
        errorMessage={getErrorMessage(invitations.error, "Invitations could not be loaded.")}
        onRetry={() => void invitations.refetch()}
        emptyTitle={
          search || activeFilters.length > 0
            ? "No invitations match these filters."
            : "No invitations have been sent yet."
        }
        emptyDescription={
          search || activeFilters.length > 0
            ? "Try different filters or clear them to see every invitation."
            : "Send an invitation to get a tenant started on the portal."
        }
        emptyActionLabel="Send an invitation"
        onEmptyAction={openCreate}
      />

      <PaginationControls
        page={page}
        pageSize={pageSize}
        total={totalInvitations}
        onPageChange={setPage}
      />

      <FormSheet
        open={createOpen}
        title="Send an invitation"
        description="Invite a tenant to create their portal account."
        onClose={closeCreate}
      >
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <div className="field">
            <label htmlFor="invitation-tenant" className="field-label">
              Tenant
            </label>
            <select
              id="invitation-tenant"
              className="field-input"
              value={tenantId}
              onChange={(event) => setTenantId(event.target.value)}
              disabled={tenants.isLoading || tenantOptions.length === 0}
              required
            >
              <option value="">
                {tenants.isLoading ? "Loading tenants..." : "Select a tenant"}
              </option>
              {tenantOptions.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>
                  {tenant.lastName}, {tenant.firstName} ({tenant.email})
                </option>
              ))}
            </select>
          </div>
          {tenants.isError ? (
            <p role="alert" className="text-sm text-danger-dark">
              {getErrorMessage(tenants.error, "Tenants could not be loaded.")}
            </p>
          ) : null}
          {tenantOptions.length === 0 && !tenants.isLoading ? (
            <p className="text-sm text-muted">
              No tenants are available yet. Add a tenant before sending an invitation.
            </p>
          ) : null}
          {createState.error ? (
            <p
              role="alert"
              className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-dark"
            >
              {createErrorMessage}{" "}
              {pendingDuplicate ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="ml-2"
                  aria-label={`Resend invitation for ${pendingDuplicate.email}`}
                  disabled={resendState.isLoading}
                  onClick={() => void resend(pendingDuplicate.id)}
                >
                  Resend invitation
                </Button>
              ) : null}
            </p>
          ) : null}
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={closeCreate}>
              Cancel
            </Button>
            <Button disabled={createState.isLoading || !tenantId} type="submit">
              {createState.isLoading ? "Sending..." : "Send invitation"}
            </Button>
          </div>
        </form>
      </FormSheet>
    </div>
  );
}
