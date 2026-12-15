import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import DocumentsPage from "./DocumentsPage";
import { authState, renderWithProviders } from "../test/utils";
import { paged } from "../test/apiStub";

const agreement = {
  id: 1,
  leaseId: 7,
  tenantId: 3,
  propertyId: 2,
  unitId: 11,
  status: "PendingSignature",
  version: 1,
  propertyName: "Alpha",
  unitNumber: "1A",
  tenantName: "Test Tenant",
  tenantEmail: "tenant@test.local",
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1250,
  securityDeposit: 625,
  paymentDueDay: 5,
  termsText: "Default terms.",
  contentSha256: "abc123",
  issuedAtUtc: "2026-01-02T00:00:00Z",
  expiresAtUtc: "2026-02-01T00:00:00Z",
  managerSignerName: "admin",
  managerSignedAtUtc: "2026-01-02T00:00:00Z",
  tenantSignerName: null,
  tenantSignedAtUtc: null,
  tenantConsentText: null,
  tenantConsentAtUtc: null,
  voidedAtUtc: null,
  voidReason: null,
  createdBy: "admin",
  createdAtUtc: "2026-01-01T00:00:00Z",
  updatedAtUtc: null,
};

const draftAgreement = { ...agreement, id: 9, status: "Draft" };

type RecordedCall = { url: string; method: string; body?: string };

function stubDocumentsApi(agreements: Array<typeof agreement>) {
  const calls: RecordedCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const parsed = new URL(raw, "http://localhost");
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    let bodyText = typeof init?.body === "string" ? init.body : undefined;
    if (!bodyText && input instanceof Request && method !== "GET" && method !== "HEAD") {
      bodyText = await input
        .clone()
        .text()
        .catch(() => undefined);
    }
    calls.push({
      url: parsed.pathname + parsed.search,
      method,
      body: bodyText,
    });

    const route = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });

    if (parsed.pathname === "/api/properties") return route(paged([{ id: 2, name: "Alpha" }]));
    if (parsed.pathname === "/api/leases")
      return route(
        paged([
          {
            id: 7,
            unitId: 11,
            tenantId: 3,
            monthlyRent: 1250,
            isActive: true,
            storedIsActive: true,
          },
        ]),
      );
    if (parsed.pathname === "/api/documents" && method === "GET") {
      const status = parsed.searchParams.get("status");
      const filtered = status ? agreements.filter((a) => a.status === status) : agreements;
      return route(paged(filtered));
    }
    if (parsed.pathname === "/api/documents" && method === "POST")
      return route(draftAgreement, 201);
    const byId = parsed.pathname.match(/^\/api\/documents\/(\d+)$/);
    if (byId && method === "GET") {
      const found = agreements.find((a) => a.id === Number(byId[1])) ?? draftAgreement;
      return route(found);
    }
    if (byId && method === "PUT") {
      const body = JSON.parse(calls[calls.length - 1]?.body ?? "{}") as Record<string, unknown>;
      return route({ ...draftAgreement, ...body, id: Number(byId[1]) });
    }

    return route({ message: "Not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

function renderPage() {
  return renderWithProviders(<DocumentsPage />, { auth: authState("Admin") });
}

describe("DocumentsPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists agreements with their status and PDF actions", async () => {
    stubDocumentsApi([agreement]);
    renderPage();

    expect(await screen.findByText("Test Tenant")).toBeInTheDocument();
    // Matches both the status filter option and the row badge.
    expect(screen.getAllByText("Pending signature").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Download agreement 1 PDF" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview agreement 1 PDF" })).toBeInTheDocument();
  });

  it("shows an empty state when no agreements match", async () => {
    stubDocumentsApi([]);
    renderPage();

    expect(await screen.findByText("No agreements match these filters.")).toBeInTheDocument();
  });

  it("filters by status through the API query", async () => {
    const { calls } = stubDocumentsApi([agreement, draftAgreement]);
    const { user } = renderPage();

    await screen.findAllByText("Test Tenant");
    await user.selectOptions(screen.getByLabelText("Status"), "Draft");

    expect(await screen.findByRole("cell", { name: "Draft" })).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("status=Draft"))).toBe(true);
  });

  it("preserves exact UTC instants when saving an unchanged draft", async () => {
    const draft = {
      ...agreement,
      status: "Draft",
      startDateUtc: "2026-06-15T08:30:00.000Z",
      endDateUtc: "2027-06-15T08:30:00.000Z",
    };
    const { calls } = stubDocumentsApi([draft]);
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Edit agreement 1" }));
    await user.click(await screen.findByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Draft saved.")).toBeInTheDocument();

    const put = calls.find((c) => c.method === "PUT");
    expect(put).toBeTruthy();
    const body = JSON.parse(put!.body!) as Record<string, unknown>;
    expect(body.startDateUtc).toBe("2026-06-15T08:30:00.000Z");
    expect(body.endDateUtc).toBe("2027-06-15T08:30:00.000Z");
  });

  it("generates a draft from a lease and opens the editor", async () => {
    stubDocumentsApi([]);
    const { user } = renderPage();

    const leaseOption = await screen.findByRole("option", { name: /Lease #7/ });
    await user.selectOptions(screen.getByLabelText("Lease"), leaseOption);
    await user.click(screen.getByRole("button", { name: "Generate draft" }));

    expect(
      await screen.findByText("Draft agreement generated from the lease terms."),
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Save draft" })).toBeInTheDocument();
    expect(screen.getByLabelText("Terms")).toHaveValue("Default terms.");
    expect(screen.getByLabelText("Manager signature (typed name)")).toHaveValue("admin");
  });

  it("shows a validation error instead of throwing when draft dates are cleared", async () => {
    stubDocumentsApi([draftAgreement]);
    const { user } = renderWithProviders(<DocumentsPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Edit agreement 9" }));
    const startInput = await screen.findByLabelText("Lease start");
    await user.clear(startInput);
    await user.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Lease start and end dates are required.")).toBeInTheDocument();
  });

  it("renders draft agreements read-only for Staff", async () => {
    stubDocumentsApi([draftAgreement]);
    const { user } = renderWithProviders(<DocumentsPage />, { auth: authState("Staff") });

    await user.click(await screen.findByRole("button", { name: "Edit agreement 9" }));

    expect(await screen.findByText("Term")).toBeInTheDocument();
    expect(screen.queryByLabelText("Lease start")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
  });
});
