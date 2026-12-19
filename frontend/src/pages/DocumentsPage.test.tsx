import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import DocumentsPage from "./DocumentsPage";
import type { LeaseAgreement } from "../services/endpoints/documentsApi";
import { authState, renderWithProviders } from "../test/utils";
import { paged } from "../test/apiStub";

const agreement: LeaseAgreement = {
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

const draftAgreement: LeaseAgreement = {
  ...agreement,
  id: 9,
  status: "Draft",
  issuedAtUtc: null,
};

type RecordedCall = { url: string; method: string; body?: string };

function stubDocumentsApi(agreements: LeaseAgreement[], options: { pdfStatus?: number } = {}) {
  const calls: RecordedCall[] = [];
  const items = agreements.map((item) => ({ ...item }));
  let nextId = Math.max(20, ...items.map((item) => item.id)) + 1;
  let nextVersion = 2;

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
      const filtered = status ? items.filter((a) => a.status === status) : items;
      return route(paged(filtered));
    }
    if (parsed.pathname === "/api/documents" && method === "POST") {
      const created = { ...draftAgreement };
      if (!items.some((item) => item.id === created.id)) items.push(created);
      return route(created, 201);
    }
    const byId = parsed.pathname.match(/^\/api\/documents\/(\d+)$/);
    if (byId && method === "GET") {
      const found = items.find((a) => a.id === Number(byId[1])) ?? draftAgreement;
      return route(found);
    }
    if (byId && method === "PUT") {
      const body = JSON.parse(bodyText ?? "{}") as Record<string, unknown>;
      const index = items.findIndex((a) => a.id === Number(byId[1]));
      const updated = {
        ...(index >= 0 ? items[index] : draftAgreement),
        ...body,
        id: Number(byId[1]),
      };
      if (index >= 0) items[index] = updated;
      return route(updated);
    }
    const action = parsed.pathname.match(/^\/api\/documents\/(\d+)\/(issue|void|renew)$/);
    if (action && method === "POST") {
      const target = items.find((a) => a.id === Number(action[1]));
      if (!target) return route({ message: "Not found" }, 404);
      if (action[2] === "issue") {
        const body = JSON.parse(bodyText ?? "{}") as { managerSignerName?: string };
        const updated = {
          ...target,
          status: "PendingSignature",
          issuedAtUtc: "2026-01-02T00:00:00Z",
          managerSignerName: body.managerSignerName ?? null,
          managerSignedAtUtc: "2026-01-02T00:00:00Z",
        };
        target.status = updated.status;
        target.issuedAtUtc = updated.issuedAtUtc;
        target.managerSignerName = updated.managerSignerName;
        target.managerSignedAtUtc = updated.managerSignedAtUtc;
        return route(updated);
      }
      if (action[2] === "void") {
        const body = JSON.parse(bodyText ?? "{}") as { reason?: string };
        const updated = {
          ...target,
          status: "Void",
          voidedAtUtc: "2026-01-03T00:00:00Z",
          voidReason: body.reason ?? null,
        };
        Object.assign(target, updated);
        return route(updated);
      }
      const renewed = {
        ...target,
        id: nextId++,
        version: nextVersion++,
        status: "Draft",
        issuedAtUtc: null,
        expiresAtUtc: null,
        managerSignerName: null,
        managerSignedAtUtc: null,
        tenantSignerName: null,
        tenantSignedAtUtc: null,
        voidedAtUtc: null,
        voidReason: null,
      };
      items.push(renewed);
      return route(renewed);
    }
    if (parsed.pathname.match(/^\/api\/documents\/\d+\/pdf$/)) {
      if (options.pdfStatus && options.pdfStatus >= 400) {
        return route({ detail: "PDF service unavailable." }, options.pdfStatus);
      }
      return new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      });
    }

    return route({ message: "Not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

function renderPage(role: "Admin" | "Manager" | "Staff" = "Admin") {
  return renderWithProviders(<DocumentsPage />, { auth: authState(role) });
}

async function selectStatus(user: ReturnType<typeof renderWithProviders>["user"], label: string) {
  await user.click(screen.getByRole("combobox", { name: "Status" }));
  await user.click(await screen.findByRole("option", { name: label }));
}

describe("DocumentsPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists agreements with their lifecycle status and PDF actions", async () => {
    stubDocumentsApi([agreement]);
    renderPage();

    expect(await screen.findByText("Test Tenant")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Agreements" });
    expect(within(table).getByText("Issued")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF agreement 1" })).toBeInTheDocument();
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
    await selectStatus(user, "Draft");

    expect(await screen.findByRole("cell", { name: "Draft" })).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("status=Draft"))).toBe(true);
  });

  it("shows the document lifecycle stepper in the detail sheet", async () => {
    stubDocumentsApi([agreement]);
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Open agreement 1" }));
    const lifecycle = await screen.findByRole("region", { name: "Agreement lifecycle" });
    expect(within(lifecycle).getByText("Draft")).toBeInTheDocument();
    expect(within(lifecycle).getByText("Issued")).toBeInTheDocument();
    expect(within(lifecycle).getByText("Signed")).toBeInTheDocument();
    expect(within(lifecycle).getByText("Issued").closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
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

    await user.click(await screen.findByRole("button", { name: "Open agreement 1" }));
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

    await user.click(await screen.findByRole("button", { name: "Add agreement" }));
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

  it("issues a draft agreement to the tenant for signature", async () => {
    const { calls } = stubDocumentsApi([draftAgreement]);
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Open agreement 9" }));
    await user.click(await screen.findByRole("button", { name: "Sign & issue to tenant" }));

    expect(
      await screen.findByText("Agreement issued to the tenant for signature."),
    ).toBeInTheDocument();
    const issue = calls.find((c) => c.url.endsWith("/api/documents/9/issue"));
    expect(issue).toBeTruthy();
    expect(JSON.parse(issue!.body!)).toEqual({ managerSignerName: "admin" });
  });

  it("voids an agreement after a reason is provided in the alert dialog", async () => {
    const { calls } = stubDocumentsApi([agreement]);
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Void agreement 1" }));
    expect(
      await screen.findByRole("alertdialog", { name: "Void agreement #1" }),
    ).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirm void" });
    expect(confirm).toBeDisabled();

    const reason = screen.getByLabelText("Reason for voiding agreement #1");
    await user.type(reason, "ab");
    expect(confirm).toBeDisabled();

    await user.clear(reason);
    await user.type(reason, "Duplicate agreement");
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(await screen.findByText("Agreement voided.")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole("alertdialog", { name: "Void agreement #1" }),
      ).not.toBeInTheDocument(),
    );
    const voidCall = calls.find((c) => c.url.endsWith("/api/documents/1/void"));
    expect(voidCall).toBeTruthy();
    expect(JSON.parse(voidCall!.body!)).toEqual({ reason: "Duplicate agreement" });
  });

  it("renews a signed agreement into a new draft version", async () => {
    const signed = { ...agreement, status: "Signed" };
    stubDocumentsApi([signed]);
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Renew agreement 1" }));

    expect(
      await screen.findByText("Renewal agreement generated as a new draft."),
    ).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: /version 2 \(Draft\)/ })).toBeInTheDocument();
  });

  it("shows a validation error instead of throwing when draft dates are cleared", async () => {
    stubDocumentsApi([draftAgreement]);
    const { user } = renderWithProviders(<DocumentsPage />, { auth: authState("Admin") });

    await user.click(await screen.findByRole("button", { name: "Open agreement 9" }));
    const startInput = await screen.findByLabelText("Lease start");
    await user.clear(startInput);
    await user.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Lease start and end dates are required.")).toBeInTheDocument();
  });

  it("renders draft agreements read-only for Staff", async () => {
    stubDocumentsApi([draftAgreement]);
    const { user } = renderWithProviders(<DocumentsPage />, { auth: authState("Staff") });

    expect(screen.queryByRole("button", { name: "Add agreement" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Open agreement 9" }));

    expect(await screen.findByText("Term")).toBeInTheDocument();
    expect(screen.queryByLabelText("Lease start")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
  });

  it("surfaces an alert when a document PDF cannot be loaded", async () => {
    stubDocumentsApi([agreement], { pdfStatus: 500 });
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Download PDF agreement 1" }));

    expect(
      await screen.findByText("The PDF could not be loaded. Please try again."),
    ).toBeInTheDocument();
  });

  it("does not mark unreached Issued or Signed steps complete when voided from Draft", async () => {
    const voidedFromDraft: LeaseAgreement = {
      ...draftAgreement,
      id: 14,
      status: "Void",
      issuedAtUtc: null,
      tenantSignedAtUtc: null,
      voidedAtUtc: "2026-01-05T00:00:00Z",
      voidReason: "Cancelled before issue",
    };
    stubDocumentsApi([voidedFromDraft]);
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Open agreement 14" }));

    const lifecycle = await screen.findByRole("region", { name: "Agreement lifecycle" });
    const steps = within(lifecycle).getAllByRole("listitem");
    expect(steps[0]).toHaveClass("border-success-line");
    expect(steps[1]).not.toHaveClass("border-success-line");
    expect(steps[2]).not.toHaveClass("border-success-line");
    expect(steps[3]).toHaveAttribute("aria-current", "step");
  });
});
