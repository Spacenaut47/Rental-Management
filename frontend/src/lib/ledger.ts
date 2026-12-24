import type { RentInvoice } from "../services/endpoints/invoicesApi";
import type { Payment } from "../services/endpoints/paymentsApi";
import { chargeTypeLabel, invoiceStatusLabel, paymentMethodLabel } from "./labels";

export type LedgerRow = {
  id: number;
  key: string;
  kind: "charge" | "payment";
  date: string;
  label: string;
  sublabel: string;
  charge?: number;
  payment?: number;
  balance: number;
  voided: boolean;
};

const VOID_STATUS = 4;

function isVoided(invoice: RentInvoice): boolean {
  return invoice.status === VOID_STATUS || Boolean(invoice.voidedAtUtc);
}

type Entry = Omit<LedgerRow, "id" | "balance"> & {
  sortAt: number;
  order: number;
  entityId: number;
};

function timeOf(value: string): number {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Merges invoices (charges) and payments into one chronological ledger with a
 * running balance. Voided charges stay visible but do not move the balance.
 */
export function buildLedgerRows(invoices: RentInvoice[], payments: Payment[]): LedgerRow[] {
  const entries: Entry[] = [
    ...invoices.map<Entry>((inv) => {
      const voided = isVoided(inv);
      return {
        key: `inv-${inv.id}`,
        kind: "charge",
        date: inv.dueDate,
        label: `${inv.code ?? `INV-${inv.id}`} · ${chargeTypeLabel(inv.type)}`,
        sublabel: [inv.description, invoiceStatusLabel(inv.status)].filter(Boolean).join(" · "),
        charge: inv.amount,
        voided,
        sortAt: timeOf(inv.dueDate),
        order: 0,
        entityId: inv.id,
      };
    }),
    ...payments.map<Entry>((p) => ({
      key: `pay-${p.id}`,
      kind: "payment",
      date: p.paidOnUtc,
      label: `${p.code ?? `PAY-${p.id}`} · ${paymentMethodLabel(p.method)}`,
      sublabel: [p.reference, p.notes].filter(Boolean).join(" · "),
      payment: p.amount,
      voided: false,
      sortAt: timeOf(p.paidOnUtc),
      order: 1,
      entityId: p.id,
    })),
  ];

  entries.sort((a, b) => a.sortAt - b.sortAt || a.order - b.order || a.entityId - b.entityId);

  let balance = 0;
  return entries.map(({ sortAt, order, entityId, ...row }, index) => {
    void sortAt;
    void order;
    void entityId;
    if (row.kind === "charge" && !row.voided) balance += row.charge ?? 0;
    if (row.kind === "payment") balance -= row.payment ?? 0;
    return { ...row, id: index + 1, balance: Math.round(balance * 100) / 100 };
  });
}
