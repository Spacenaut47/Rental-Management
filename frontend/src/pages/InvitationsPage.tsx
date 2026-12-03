import { useMemo, useState } from "react";
import Button from "../components/ui/Button";
import { getErrorMessage } from "../lib/errors";
import { useListTenantsQuery } from "../services/endpoints/tenantsApi";
import {
  useCreateTenantInvitationMutation,
  useListTenantInvitationsQuery,
  useResendTenantInvitationMutation,
  useRevokeTenantInvitationMutation,
} from "../services/endpoints/tenantInvitationsApi";
import type { TenantInvitationCreated } from "../services/endpoints/tenantInvitationsApi";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

const statusStyles: Record<string, string> = {
  Pending: "bg-amber-50 text-amber-700",
  Accepted: "bg-emerald-50 text-emerald-700",
  Revoked: "bg-slate-100 text-slate-600",
  Expired: "bg-red-50 text-red-700",
};

export default function InvitationsPage() {
  const [tenantId, setTenantId] = useState("");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<TenantInvitationCreated | null>(null);
  const [copied, setCopied] = useState(false);

  const tenants = useListTenantsQuery({ pageSize: 100, sortBy: "lastName", sortDir: "asc" });
  const invitations = useListTenantInvitationsQuery({ page, pageSize: 20 });
  const [createInvitation, createState] = useCreateTenantInvitationMutation();
  const [resendInvitation, resendState] = useResendTenantInvitationMutation();
  const [revokeInvitation, revokeState] = useRevokeTenantInvitationMutation();

  const tenantOptions = useMemo(() => tenants.data?.items ?? [], [tenants.data]);
  const totalPages = Math.max(
    1,
    Math.ceil((invitations.data?.total ?? 0) / (invitations.data?.pageSize ?? 20)),
  );

  const showCreated = (invitation: TenantInvitationCreated, message: string) => {
    setCreated(invitation);
    setCopied(false);
    setNotice(message);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    if (!tenantId) return;

    try {
      const invitation = await createInvitation({ tenantId: Number(tenantId) }).unwrap();
      showCreated(invitation, "Invitation created.");
      setTenantId("");
    } catch {
      // Mutation state renders the error below.
    }
  };

  const resend = async (id: number) => {
    setNotice(null);
    try {
      const invitation = await resendInvitation(id).unwrap();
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
    } catch {
      setCopied(false);
      setNotice("Copy failed. Select the link and copy it manually.");
    }
  };

  const mutationError = createState.error ?? resendState.error ?? revokeState.error ?? null;

  return (
    <div className="p-4">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Tenant invitations
          </h1>
          <p className="text-sm text-slate-600">
            Invite a tenant to create a portal account. Links are single-use and expire
            automatically.
          </p>
        </div>
      </div>

      <section className="panel mb-6" aria-labelledby="invitation-create-title">
        <h2 id="invitation-create-title" className="panel-title">
          Send an invitation
        </h2>
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3 p-5">
          <div className="field min-w-64 flex-1">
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
          <Button disabled={createState.isLoading || !tenantId}>
            {createState.isLoading ? "Sending..." : "Send invitation"}
          </Button>
        </form>
        {tenants.isError ? (
          <p role="alert" className="px-5 pb-5 text-sm text-red-700">
            {getErrorMessage(tenants.error, "Tenants could not be loaded.")}
          </p>
        ) : null}
        {tenantOptions.length === 0 && !tenants.isLoading ? (
          <p className="px-5 pb-5 text-sm text-slate-500">
            No tenants are available yet. Add a tenant before sending an invitation.
          </p>
        ) : null}
      </section>

      {notice ? (
        <p
          role="status"
          className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
        >
          {notice}
        </p>
      ) : null}

      {mutationError ? (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {getErrorMessage(mutationError, "The invitation action failed.")}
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
            <p className="text-sm text-slate-700">
              Share this link with the tenant if email delivery is not configured. It expires{" "}
              {formatDate(created.expiresAtUtc)}.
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
              <Button type="button" variant="secondary" onClick={copyLink}>
                {copied ? "Copied" : "Copy link"}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      <section className="panel" aria-labelledby="invitation-list-title">
        <h2 id="invitation-list-title" className="panel-title">
          Invitation history
        </h2>
        <div className="p-5">
          {invitations.isLoading ? (
            <p className="text-sm text-slate-500">Loading invitations...</p>
          ) : null}
          {invitations.isError ? (
            <p role="alert" className="text-sm text-red-700">
              {getErrorMessage(invitations.error, "Invitations could not be loaded.")}
            </p>
          ) : null}
          {invitations.data && invitations.data.items.length === 0 ? (
            <p className="text-sm text-slate-500">No invitations have been sent yet.</p>
          ) : null}
          {invitations.data && invitations.data.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-slate-500">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Tenant
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Created
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Expires
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.data.items.map((invitation) => (
                    <tr key={invitation.id} className="border-b border-line/70">
                      <td className="py-2 pr-4 break-all">{invitation.email}</td>
                      <td className="py-2 pr-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                            statusStyles[invitation.status] ?? "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {invitation.status}
                        </span>
                      </td>
                      <td className="py-2 pr-4">{formatDate(invitation.createdAtUtc)}</td>
                      <td className="py-2 pr-4">{formatDate(invitation.expiresAtUtc)}</td>
                      <td className="py-2">
                        {invitation.status === "Accepted" ? (
                          <span className="text-xs text-slate-500">Account linked</span>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {invitation.status !== "Revoked" ? (
                              <Button
                                type="button"
                                variant="secondary"
                                className="px-2 py-1 text-xs"
                                aria-label={`Resend invitation for ${invitation.email}`}
                                disabled={resendState.isLoading}
                                onClick={() => resend(invitation.id)}
                              >
                                Resend
                              </Button>
                            ) : null}
                            {invitation.status !== "Revoked" ? (
                              <Button
                                type="button"
                                variant="danger"
                                className="px-2 py-1 text-xs"
                                aria-label={`Revoke invitation for ${invitation.email}`}
                                disabled={revokeState.isLoading}
                                onClick={() => revoke(invitation.id)}
                              >
                                Revoke
                              </Button>
                            ) : null}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {invitations.data && invitations.data.total > invitations.data.pageSize ? (
            <div className="mt-4 flex items-center justify-between text-sm">
              <Button
                type="button"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Previous
              </Button>
              <span className="text-slate-600">
                Page {invitations.data.page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
