import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import PaymentReceiptModal, { type PaymentReceiptData } from "./PaymentReceiptModal";
import { renderWithProviders } from "../../test/utils";

const receipt: PaymentReceiptData = {
  payment: {
    id: 42,
    leaseId: 7,
    paidOnUtc: "2026-03-01T00:00:00Z",
    amount: 1250,
    method: 3,
    reference: "REF-42",
    notes: "March rent",
  },
  tenantName: "Test Tenant",
  tenantEmail: "tenant@test.local",
  propertyName: "Alpha",
  unitNumber: "1A",
};

describe("PaymentReceiptModal", () => {
  it("renders the printable receipt details and prints on request", async () => {
    const printSpy = vi.fn();
    Object.defineProperty(window, "print", {
      configurable: true,
      value: printSpy,
    });
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <PaymentReceiptModal open receipt={receipt} onClose={onClose} />,
    );

    const dialog = screen.getByRole("dialog", { name: "Payment Receipt" });
    expect(dialog).toHaveClass("print-receipt");
    expect(screen.getByText("REC-42")).toBeInTheDocument();
    expect(screen.getByText("Test Tenant")).toBeInTheDocument();
    expect(screen.getByText("tenant@test.local")).toBeInTheDocument();
    expect(screen.getByText("Alpha · Unit 1A")).toBeInTheDocument();
    expect(screen.getByText("$1,250.00")).toBeInTheDocument();
    expect(screen.getByText("Mar 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("Bank transfer")).toBeInTheDocument();
    expect(screen.getByText("REF-42")).toBeInTheDocument();
    expect(screen.getByText("Paid")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Print Receipt" }));
    expect(printSpy).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Close receipt" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("falls back gracefully when lookup details are missing", () => {
    renderWithProviders(
      <PaymentReceiptModal
        open
        receipt={{
          payment: {
            id: 9,
            leaseId: 5,
            paidOnUtc: "",
            amount: 500,
            method: 99,
          },
        }}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByText("Tenant", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("Lease #5")).toBeInTheDocument();
    expect(screen.getByText("$500.00")).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("stays closed when no receipt is selected", () => {
    renderWithProviders(<PaymentReceiptModal open receipt={null} onClose={() => undefined} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows loading status and disables printing while receipt details are loading", () => {
    renderWithProviders(
      <PaymentReceiptModal open receipt={receipt} isLoadingDetails onClose={() => undefined} />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading receipt details…");
    expect(screen.getByRole("button", { name: "Print Receipt" })).toBeDisabled();
  });
});
