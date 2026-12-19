import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import LeaseRenewalDrawer from "./LeaseRenewalDrawer";
import type { LeaseAgreement } from "../../services/endpoints/documentsApi";
import { paged } from "../../test/apiStub";
import { authState, renderWithProviders } from "../../test/utils";

const lease = {
  id: 7,
  unitId: 11,
  tenantId: 3,
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1200,
  securityDeposit: 600,
};

const signedAgreement: LeaseAgreement = {
  id: 4,
  leaseId: 7,
  tenantId: 3,
  propertyId: 2,
  unitId: 11,
  status: "Signed",
  version: 1,
  propertyName: "Alpha",
  unitNumber: "1A",
  tenantName: "Test Tenant",
  tenantEmail: "tenant@test.local",
  startDateUtc: "2026-01-01T00:00:00Z",
  endDateUtc: "2026-12-31T00:00:00Z",
  monthlyRent: 1200,
  securityDeposit: 600,
  paymentDueDay: 5,
  termsText: "Default terms.",
  contentSha256: "abc123",
  issuedAtUtc: "2026-01-02T00:00:00Z",
  expiresAtUtc: "2026-02-01T00:00:00Z",
  managerSignerName: "admin",
  managerSignedAtUtc: "2026-01-02T00:00:00Z",
  tenantSignerName: "Test Tenant",
  tenantSignedAtUtc: "2026-01-03T00:00:00Z",
  tenantConsentText: null,
  tenantConsentAtUtc: null,
  voidedAtUtc: null,
  voidReason: null,
  createdBy: "admin",
  createdAtUtc: "2026-01-01T00:00:00Z",
  updatedAtUtc: null,
};

type RecordedCall = { url: string; method: string; body?: string };

function stubDocumentsApi(agreements: LeaseAgreement[], options: { failList?: boolean } = {}) {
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
    calls.push({ url: parsed.pathname + parsed.search, method, body: bodyText });

    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });

    if (parsed.pathname === "/api/documents" && method === "GET") {
      if (options.failList) return json({ message: "Documents unavailable." }, 500);
      const leaseId = parsed.searchParams.get("leaseId");
      const status = parsed.searchParams.get("status");
      const filtered = agreements.filter(
        (agreement) =>
          (!leaseId || String(agreement.leaseId) === leaseId) &&
          (!status || agreement.status === status),
      );
      return json(paged(filtered));
    }

    const renew = parsed.pathname.match(/^\/api\/documents\/(\d+)\/renew$/);
    if (renew && method === "POST") {
      const source = agreements.find((agreement) => agreement.id === Number(renew[1]));
      if (!source) return json({ message: "Not found." }, 404);
      const body = JSON.parse(bodyText ?? "{}") as Record<string, unknown>;
      return json({
        ...source,
        ...body,
        id: 42,
        status: "Draft",
        version: source.version + 1,
      });
    }

    return json({ message: "Not found." }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LeaseRenewalDrawer", () => {
  it("pre-fills the next term and calculates a percent rent increase live", async () => {
    stubDocumentsApi([signedAgreement]);
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    expect(within(dialog).getByLabelText("Next term start date")).toHaveValue("2026-12-31");
    expect(within(dialog).getByLabelText("Next term end date")).toHaveValue("2027-12-30");
    expect(within(dialog).getByText(/Jan 1, 2026\s+-\s+Dec 31, 2026/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));

    expect(within(dialog).getByRole("heading", { name: "Rent Adjustment" })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: "% increase" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const input = within(dialog).getByLabelText("Increase percentage");
    await user.clear(input);
    await user.type(input, "10");

    expect(within(dialog).getByText("$1,200.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$1,320.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$15,800.40")).toBeInTheDocument();
    expect(within(dialog).getByText("12.0 months")).toBeInTheDocument();
    expect(within(dialog).getByText(/10% increase from \$1,200\.00/)).toBeInTheDocument();
  });

  it("switches between flat and custom rent adjustments", async () => {
    stubDocumentsApi([signedAgreement]);
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));

    await user.click(within(dialog).getByRole("radio", { name: "Flat amount" }));
    expect(within(dialog).getByRole("radio", { name: "Flat amount" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const flatInput = within(dialog).getByLabelText("Flat increase amount (USD)");
    await user.clear(flatInput);
    await user.type(flatInput, "150");
    expect(within(dialog).getByText("$1,350.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$16,159.50")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/\$150\.00 flat increase from \$1,200\.00/),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("radio", { name: "Custom rent" }));
    const customInput = within(dialog).getByLabelText("Custom monthly rent (USD)");
    expect(customInput).toHaveValue(1200);
    await user.clear(customInput);
    await user.type(customInput, "1500");
    expect(within(dialog).getByText("$1,500.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$17,955.00")).toBeInTheDocument();
    expect(within(dialog).getByText(/Custom rent set from \$1,200\.00/)).toBeInTheDocument();
  });

  it("validates term dates and preserves values when navigating back", async () => {
    stubDocumentsApi([signedAgreement]);
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    const endDate = within(dialog).getByLabelText("Next term end date");
    await user.clear(endDate);
    await user.type(endDate, "2026-12-01");
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Next term end date must be after the start date.",
    );
    expect(within(dialog).getByRole("heading", { name: "Term & Dates" })).toBeInTheDocument();

    await user.clear(endDate);
    await user.type(endDate, "2027-12-30");
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));
    const percentInput = within(dialog).getByLabelText("Increase percentage");
    await user.clear(percentInput);
    await user.type(percentInput, "5");
    await user.click(within(dialog).getByRole("button", { name: /^Back$/ }));

    expect(within(dialog).getByRole("heading", { name: "Term & Dates" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Next term end date")).toHaveValue("2027-12-30");

    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));
    expect(within(dialog).getByLabelText("Increase percentage")).toHaveValue(5);
    await user.click(within(dialog).getByRole("button", { name: /Next: Review & Confirm/ }));
    expect(within(dialog).getByRole("heading", { name: "Review & Confirm" })).toBeInTheDocument();
    expect(within(dialog).getByText("$1,260.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$15,082.20")).toBeInTheDocument();
  });

  it("reviews and submits the renewal using the agreement renewal endpoint", async () => {
    const calls = stubDocumentsApi([signedAgreement]);
    const onClose = vi.fn();
    const onRenewed = vi.fn();
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={onClose} onRenewed={onRenewed} />,
      { auth: authState("Manager") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));
    const input = within(dialog).getByLabelText("Increase percentage");
    await user.clear(input);
    await user.type(input, "10");
    await user.click(within(dialog).getByRole("button", { name: /Next: Review & Confirm/ }));

    expect(within(dialog).getByRole("heading", { name: "Review & Confirm" })).toBeInTheDocument();
    expect(
      await within(dialog).findByText(/Source agreement: #4 \(Signed, v1\)/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Lease #7 renewal")).toBeInTheDocument();
    expect(within(dialog).getByText("$1,320.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$15,800.40")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Confirm Renewal" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onRenewed).toHaveBeenCalledWith(expect.objectContaining({ id: 42, status: "Draft" }));
    const renewCall = calls.find((call) => call.url === "/api/documents/4/renew");
    expect(renewCall).toBeTruthy();
    expect(renewCall?.method).toBe("POST");
    expect(JSON.parse(renewCall?.body ?? "{}")).toEqual({
      startDateUtc: "2026-12-31T00:00:00.000Z",
      endDateUtc: "2027-12-30T00:00:00.000Z",
      monthlyRent: 1320,
    });
  });

  it("disables submission when the lease has no signed or expired agreement", async () => {
    const draftAgreement = { ...signedAgreement, status: "Draft", id: 5 };
    stubDocumentsApi([draftAgreement]);
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));
    await user.click(within(dialog).getByRole("button", { name: /Next: Review & Confirm/ }));

    expect(
      await within(dialog).findByText(/Renewal requires a signed or expired agreement/),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirm Renewal" })).toBeDisabled();
    expect(within(dialog).getByRole("link", { name: "Open Documents" })).toHaveAttribute(
      "href",
      "/documents",
    );
  });

  it("shows a retry action when agreements fail to load", async () => {
    stubDocumentsApi([signedAgreement], { failList: true });
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));
    await user.click(within(dialog).getByRole("button", { name: /Next: Review & Confirm/ }));

    expect(
      await within(dialog).findByText("Could not load agreements for this lease."),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Retry loading agreements" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Confirm Renewal" })).toBeDisabled();
  });

  it("renders nothing while closed or without a lease", () => {
    stubDocumentsApi([signedAgreement]);
    const { container } = renderWithProviders(
      <LeaseRenewalDrawer open={false} lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("dialog", { name: "Renew Lease" })).not.toBeInTheDocument();
  });

  it("defaults dates and rent from the resolved agreement and uses end-exclusive months", async () => {
    const newerSigned: LeaseAgreement = {
      ...signedAgreement,
      id: 9,
      version: 2,
      startDateUtc: "2027-01-01T00:00:00Z",
      endDateUtc: "2027-02-01T00:00:00Z",
      monthlyRent: 1400,
      createdAtUtc: "2026-12-01T00:00:00Z",
    };
    stubDocumentsApi([newerSigned]);
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    await waitFor(() =>
      expect(within(dialog).getByLabelText("Next term start date")).toHaveValue("2027-02-01"),
    );
    expect(within(dialog).getByLabelText("Next term end date")).toHaveValue("2027-03-04");

    await user.clear(within(dialog).getByLabelText("Next term start date"));
    await user.type(within(dialog).getByLabelText("Next term start date"), "2026-01-01");
    await user.clear(within(dialog).getByLabelText("Next term end date"));
    await user.type(within(dialog).getByLabelText("Next term end date"), "2026-02-01");
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));

    expect(within(dialog).getByText("1 months")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$1,400.00").length).toBeGreaterThanOrEqual(2);
  });

  it("blocks overflowing rent adjustments and premature Enter submission on step 2", async () => {
    const calls = stubDocumentsApi([signedAgreement]);
    const { user } = renderWithProviders(
      <LeaseRenewalDrawer open lease={lease} onClose={vi.fn()} />,
      { auth: authState("Admin") },
    );

    const dialog = await screen.findByRole("dialog", { name: "Renew Lease" });
    await user.click(within(dialog).getByRole("button", { name: /Next: Rent Adjustment/ }));
    const percentInput = within(dialog).getByLabelText("Increase percentage");
    await user.clear(percentInput);
    await user.type(percentInput, "1e307");

    await user.click(within(dialog).getByRole("button", { name: /Next: Review & Confirm/ }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Enter a valid rent adjustment amount.",
    );

    await user.clear(percentInput);
    await user.type(percentInput, "5{Enter}");
    expect(within(dialog).getByRole("heading", { name: "Rent Adjustment" })).toBeInTheDocument();
    expect(calls.some((call) => call.url.endsWith("/renew"))).toBe(false);
  });
});
