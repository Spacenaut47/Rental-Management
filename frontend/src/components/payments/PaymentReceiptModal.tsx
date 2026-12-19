import { formatCurrency } from "@/lib/currency";
import { formatUtcDate } from "@/lib/dates";
import { paymentMethodLabel } from "@/lib/labels";
import Button from "@/components/ui/Button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ReceiptPayment = {
  id: number;
  leaseId?: number;
  paidOnUtc: string;
  amount: number;
  method: number;
  reference?: string | null;
  notes?: string | null;
};

export type PaymentReceiptData = {
  payment: ReceiptPayment;
  tenantName?: string | null;
  tenantEmail?: string | null;
  propertyName?: string | null;
  unitNumber?: string | null;
};

type PaymentReceiptModalProps = {
  open: boolean;
  receipt: PaymentReceiptData | null;
  isLoadingDetails?: boolean;
  onClose: () => void;
};

function formatReceiptNumber(paymentId: number): string {
  return `REC-${paymentId}`;
}

export function PaymentReceiptModal({
  open,
  receipt,
  isLoadingDetails = false,
  onClose,
}: PaymentReceiptModalProps) {
  const payment = receipt?.payment;
  const receiptNumber = payment ? formatReceiptNumber(payment.id) : "";
  const propertyUnit = [
    receipt?.propertyName,
    receipt?.unitNumber ? `Unit ${receipt.unitNumber}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Dialog
      open={open && payment !== undefined}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="print-receipt max-h-[calc(100vh-2rem)] max-w-xl overflow-y-auto">
        {payment && receipt ? (
          <>
            <DialogHeader>
              <div className="flex items-start justify-between gap-4 pr-8">
                <div className="space-y-1">
                  <p className="text-xs font-semibold tracking-[0.2em] text-brand uppercase">
                    Rental Manager
                  </p>
                  <DialogTitle>Payment Receipt</DialogTitle>
                  <DialogDescription>
                    Receipt {receiptNumber} · Payment #{payment.id}
                  </DialogDescription>
                </div>
                <Badge variant="success">Paid</Badge>
              </div>
            </DialogHeader>

            <div className="rounded-xl border border-line bg-surface-muted/40 p-4">
              <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Receipt number
                  </dt>
                  <dd className="mt-1 font-mono font-semibold text-ink">{receiptNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Payment date
                  </dt>
                  <dd className="mt-1 text-ink">
                    {formatUtcDate(payment.paidOnUtc, "Unavailable")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Tenant
                  </dt>
                  <dd className="mt-1 text-ink">
                    <span className="block font-medium">
                      {receipt.tenantName?.trim() || "Tenant"}
                    </span>
                    {receipt.tenantEmail ? (
                      <span className="block text-xs break-all text-muted">
                        {receipt.tenantEmail}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Property / unit
                  </dt>
                  <dd className="mt-1 text-ink">
                    {propertyUnit || (payment.leaseId ? `Lease #${payment.leaseId}` : "—")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Amount paid
                  </dt>
                  <dd className="mt-1 font-display text-2xl font-semibold text-ink">
                    {formatCurrency(payment.amount)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Payment method
                  </dt>
                  <dd className="mt-1 text-ink">{paymentMethodLabel(payment.method)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                    Reference
                  </dt>
                  <dd className="mt-1 break-all text-ink">{payment.reference || "—"}</dd>
                </div>
                {payment.notes ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
                      Notes
                    </dt>
                    <dd className="mt-1 text-ink">{payment.notes}</dd>
                  </div>
                ) : null}
              </dl>
            </div>

            <p className="text-xs text-muted">
              Thank you for your payment. Keep this receipt for your records.
            </p>

            {isLoadingDetails ? (
              <p role="status" className="text-xs text-muted">
                Loading receipt details…
              </p>
            ) : null}

            <DialogFooter className="print-hide">
              <Button
                type="button"
                variant="secondary"
                aria-label="Close receipt"
                onClick={onClose}
              >
                Close
              </Button>
              <Button type="button" disabled={isLoadingDetails} onClick={() => window.print()}>
                Print Receipt
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export default PaymentReceiptModal;
