import { describe, expect, it } from "vitest";
import { buildLedgerRows } from "./ledger";
import { paymentMethodLabel } from "./labels";
import type { RentInvoice } from "../services/endpoints/invoicesApi";
import type { Payment } from "../services/endpoints/paymentsApi";

const invoice = (over: Partial<RentInvoice>): RentInvoice => ({
  id: 1,
  leaseId: 1,
  type: 1,
  billingPeriodStart: "2026-01-01",
  billingPeriodEnd: "2026-01-31",
  dueDate: "2026-01-01T00:00:00Z",
  amount: 1000,
  amountPaid: 0,
  balanceDue: 1000,
  status: 1,
  isOverdue: false,
  createdAtUtc: "2026-01-01T00:00:00Z",
  concurrencyStamp: "x",
  ...over,
});

const payment = (over: Partial<Payment>): Payment => ({
  id: 1,
  leaseId: 1,
  paidOnUtc: "2026-01-05T00:00:00Z",
  amount: 400,
  method: 3,
  ...over,
});

describe("buildLedgerRows", () => {
  it("returns an empty ledger", () => {
    expect(buildLedgerRows([], [])).toEqual([]);
  });

  it("orders chronologically and keeps a running balance", () => {
    const rows = buildLedgerRows(
      [
        invoice({ id: 2, dueDate: "2026-02-01T00:00:00Z", amount: 1000, code: "INV-002" }),
        invoice({ id: 1, description: "January rent" }),
      ],
      [payment({ id: 7, code: "PAY-007", reference: "REF" })],
    );
    expect(rows.map((r) => r.key)).toEqual(["inv-1", "pay-7", "inv-2"]);
    expect(rows.map((r) => r.balance)).toEqual([1000, 600, 1600]);
    expect(rows[0].label).toBe("INV-1 · Rent");
    expect(rows[0].sublabel).toBe("January rent · Open");
    expect(rows[1].label).toBe(`PAY-007 · ${paymentMethodLabel(3)}`);
    expect(rows[1].sublabel).toBe("REF");
  });

  it("puts charges before payments on the same day", () => {
    const rows = buildLedgerRows(
      [invoice({ id: 1 })],
      [payment({ id: 1, paidOnUtc: "2026-01-01T00:00:00Z" })],
    );
    expect(rows.map((r) => r.kind)).toEqual(["charge", "payment"]);
  });

  it("shows voided charges without changing the balance", () => {
    const rows = buildLedgerRows(
      [invoice({ id: 1, status: 4 }), invoice({ id: 2, voidedAtUtc: "2026-01-02T00:00:00Z" })],
      [],
    );
    expect(rows.every((r) => r.voided)).toBe(true);
    expect(rows.every((r) => r.balance === 0)).toBe(true);
  });

  it("tolerates unparseable dates", () => {
    const rows = buildLedgerRows([invoice({ dueDate: "not-a-date" })], []);
    expect(rows).toHaveLength(1);
  });
});
