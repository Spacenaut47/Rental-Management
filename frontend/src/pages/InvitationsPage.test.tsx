import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import InvitationsPage from "./InvitationsPage";
import { authState, renderWithProviders } from "../test/utils";
import { paged } from "../test/apiStub";

const tenant = {
  id: 5,
  firstName: "Test",
  lastName: "Tenant",
  email: "tenant@test.local",
  phone: "555-0100",
  createdAt: "2026-01-01T00:00:00Z",
};

type Invitation = {
  id: number;
  tenantId: number;
  email: string;
  createdBy: string;
  createdAtUtc: string;
  expiresAtUtc: string;
  acceptedAtUtc: string | null;
  revokedAtUtc: string | null;
  status: string;
};

const invitation: Invitation = {
  id: 12,
  tenantId: 5,
  email: "tenant@test.local",
  createdBy: "manager",
  createdAtUtc: "2026-03-01T00:00:00Z",
  expiresAtUtc: "2026-03-08T00:00:00Z",
  acceptedAtUtc: null,
  revokedAtUtc: null,
  status: "Pending",
};

const createdInvitation = {
  id: 13,
  tenantId: 5,
  email: "tenant@test.local",
  token: "token-value",
  acceptUrl: "http://localhost:5173/accept-invitation?token=token-value",
  expiresAtUtc: "2026-03-08T00:00:00Z",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubInvitations(options: { invitations?: Invitation[]; duplicate?: boolean } = {}) {
  const items = (options.invitations ?? [invitation]).map((item) => ({ ...item }));
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, "http://localhost");
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");

    if (url.pathname === "/api/tenants") return jsonResponse(paged([tenant]));
    if (url.pathname === "/api/tenant-invitations" && method === "GET") {
      return jsonResponse(paged(items));
    }
    if (url.pathname === "/api/tenant-invitations" && method === "POST") {
      if (options.duplicate) {
        return jsonResponse(
          { detail: "An invitation is already pending for this tenant. Resend it instead." },
          409,
        );
      }
      return jsonResponse(createdInvitation, 201);
    }
    const resend = url.pathname.match(/^\/api\/tenant-invitations\/(\d+)\/resend$/);
    if (resend && method === "POST") {
      return jsonResponse({ ...createdInvitation, id: Number(resend[1]) });
    }
    const revoke = url.pathname.match(/^\/api\/tenant-invitations\/(\d+)\/revoke$/);
    if (revoke && method === "POST") {
      const found = items.find((item) => item.id === Number(revoke[1]));
      if (found) {
        found.status = "Revoked";
        found.revokedAtUtc = "2026-03-02T00:00:00Z";
      }
      return new Response(null, { status: 204 });
    }

    return jsonResponse({ message: "Not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderPage() {
  return renderWithProviders(<InvitationsPage />, {
    auth: authState("Manager"),
    route: "/invitations",
  });
}

async function openCreate(user: ReturnType<typeof renderPage>["user"]) {
  await user.click(screen.getByRole("button", { name: "Add invitation" }));
  expect(await screen.findByRole("dialog", { name: "Send an invitation" })).toBeInTheDocument();
  const tenantSelect = screen.getByLabelText("Tenant");
  await waitFor(() => expect(tenantSelect).toBeEnabled());
  return tenantSelect;
}

describe("InvitationsPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists invitations with their status and actions", async () => {
    stubInvitations();
    renderPage();

    const table = await screen.findByRole("table", { name: "Tenant invitations" });
    expect(within(table).getByText("tenant@test.local")).toBeInTheDocument();
    expect(within(table).getByText("Pending")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Resend invitation for tenant@test.local" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Revoke invitation for tenant@test.local" }),
    ).toBeInTheDocument();
  });

  it("creates an invitation through the sheet and shows the hand-delivery link", async () => {
    const fetchMock = stubInvitations();
    const { user } = renderPage();

    await screen.findByText("tenant@test.local");
    const tenantSelect = await openCreate(user);
    await user.selectOptions(tenantSelect, "5");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByText("Invitation created.")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Invitation link for tenant@test.local" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Invitation link")).toHaveValue(createdInvitation.acceptUrl);
    expect(screen.queryByRole("dialog", { name: "Send an invitation" })).not.toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(([input, init]) => {
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      return method === "POST";
    });
    expect(postCall).toBeDefined();
    const body =
      postCall?.[1]?.body ??
      (postCall?.[0] instanceof Request ? await postCall[0].clone().json() : undefined);
    expect(body).toEqual({ tenantId: 5 });
  });

  it("copies the invite link with a toast confirmation", async () => {
    stubInvitations();
    const { user, store } = renderPage();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    await screen.findByText("tenant@test.local");
    const tenantSelect = await openCreate(user);
    await user.selectOptions(tenantSelect, "5");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));
    await screen.findByText("Invitation created.");
    await user.click(screen.getByRole("button", { name: "Copy Invite Link" }));

    expect(writeText).toHaveBeenCalledWith(createdInvitation.acceptUrl);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(store.getState().toasts).toEqual([
      expect.objectContaining({
        kind: "success",
        message: "Invite link copied to clipboard.",
      }),
    ]);
  });

  it("filters invitations by status on the client", async () => {
    const revokedInvitation: Invitation = {
      ...invitation,
      id: 14,
      email: "revoked@test.local",
      status: "Revoked",
      revokedAtUtc: "2026-03-02T00:00:00Z",
    };
    stubInvitations({ invitations: [invitation, revokedInvitation] });
    const { user } = renderPage();

    const table = await screen.findByRole("table", { name: "Tenant invitations" });
    expect(within(table).getByText("tenant@test.local")).toBeInTheDocument();
    expect(within(table).getByText("revoked@test.local")).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Status" }));
    await user.click(await screen.findByRole("option", { name: "Revoked" }));

    await waitFor(() =>
      expect(within(table).queryByText("tenant@test.local")).not.toBeInTheDocument(),
    );
    expect(within(table).getByText("revoked@test.local")).toBeInTheDocument();
    expect(screen.getByText("Status: Revoked")).toBeInTheDocument();
  });

  it("offers to resend an existing pending invitation after a conflict", async () => {
    stubInvitations({ duplicate: true });
    const { user } = renderPage();

    await screen.findByText("tenant@test.local");
    const tenantSelect = await openCreate(user);
    await user.selectOptions(tenantSelect, "5");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("already pending");
    const resendButton = within(alert).getByRole("button", {
      name: "Resend invitation for tenant@test.local",
    });
    await user.click(resendButton);

    expect(
      await screen.findByText("Invitation reissued. The previous link no longer works."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Invitation link")).toHaveValue(createdInvitation.acceptUrl);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Send an invitation" })).not.toBeInTheDocument(),
    );
  });

  it("revokes an invitation from the row action", async () => {
    stubInvitations();
    const { user } = renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Revoke invitation for tenant@test.local" }),
    );

    expect(await screen.findByText("Invitation revoked.")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Tenant invitations" });
    expect(await within(table).findByText("Revoked")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Revoke invitation for tenant@test.local" }),
    ).not.toBeInTheDocument();
  });

  it("paginates filtered invitations using the filtered total when status filter is active", async () => {
    const manyRevoked: Invitation[] = Array.from({ length: 22 }, (_, index) => ({
      ...invitation,
      id: 200 + index,
      email: `revoked-${index + 1}@test.local`,
      status: "Revoked",
      revokedAtUtc: "2026-03-02T00:00:00Z",
    }));
    stubInvitations({ invitations: [invitation, ...manyRevoked] });
    const { user } = renderPage();

    await screen.findByText("tenant@test.local");
    await user.click(screen.getByRole("combobox", { name: "Status" }));
    await user.click(await screen.findByRole("option", { name: "Revoked" }));

    expect(await screen.findByText("revoked-1@test.local")).toBeInTheDocument();
    expect(screen.queryByText("revoked-21@test.local")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("revoked-21@test.local")).toBeInTheDocument();
    expect(screen.getByText("revoked-22@test.local")).toBeInTheDocument();
  });

  it("looks up duplicate pending invitations by tenantId when not on the current page", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, "http://localhost");
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");

      if (url.pathname === "/api/tenants") return jsonResponse(paged([tenant]));
      if (url.pathname === "/api/tenant-invitations" && method === "GET") {
        if (url.searchParams.get("tenantId") === "5") {
          return jsonResponse(paged([invitation]));
        }
        return jsonResponse(paged([]));
      }
      if (url.pathname === "/api/tenant-invitations" && method === "POST") {
        return jsonResponse(
          { detail: "An invitation is already pending for this tenant. Resend it instead." },
          409,
        );
      }
      return jsonResponse({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { user } = renderPage();

    const tenantSelect = await openCreate(user);
    await user.selectOptions(tenantSelect, "5");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    const alert = await screen.findByRole("alert");
    expect(
      await within(alert).findByRole("button", {
        name: "Resend invitation for tenant@test.local",
      }),
    ).toBeInTheDocument();
  });

  it("ignores a late create response after the create sheet is closed", async () => {
    let resolveCreate: ((value: Response) => void) | undefined;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, "http://localhost");
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");

      if (url.pathname === "/api/tenants") return jsonResponse(paged([tenant]));
      if (url.pathname === "/api/tenant-invitations" && method === "GET") {
        return jsonResponse(paged([]));
      }
      if (url.pathname === "/api/tenant-invitations" && method === "POST") {
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      }
      return jsonResponse({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { user } = renderPage();

    const tenantSelect = await openCreate(user);
    await user.selectOptions(tenantSelect, "5");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Send an invitation" })).not.toBeInTheDocument(),
    );

    resolveCreate?.(jsonResponse(createdInvitation, 201));
    await waitFor(() => {
      expect(screen.queryByText("Invitation created.")).not.toBeInTheDocument();
    });
  });
});
