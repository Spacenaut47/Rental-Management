import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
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

const invitation = {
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

function stubInvitations() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, "http://localhost");
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");

    if (url.pathname === "/api/tenants") return jsonResponse(paged([tenant]));
    if (url.pathname === "/api/tenant-invitations" && method === "GET") {
      return jsonResponse(paged([invitation]));
    }
    if (url.pathname === "/api/tenant-invitations" && method === "POST") {
      return jsonResponse(createdInvitation, 201);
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

describe("InvitationsPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists invitations with their status", async () => {
    stubInvitations();
    renderPage();

    expect(await screen.findByText("tenant@test.local")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Resend invitation for tenant@test.local" }),
    ).toBeInTheDocument();
  });

  it("creates an invitation and shows the hand-delivery link", async () => {
    const fetchMock = stubInvitations();
    const { user } = renderPage();

    await screen.findByText("tenant@test.local");
    await user.selectOptions(screen.getByLabelText("Tenant"), "5");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByText("Invitation created.")).toBeInTheDocument();
    expect(screen.getByLabelText("Invitation link")).toHaveValue(createdInvitation.acceptUrl);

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
});
