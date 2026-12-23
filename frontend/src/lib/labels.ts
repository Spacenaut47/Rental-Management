export const paymentMethodLabels: Record<number, string> = {
  1: "Cash",
  2: "Card",
  3: "Bank transfer",
  4: "Cheque",
  5: "Online gateway",
};

export function paymentMethodLabel(method: number, fallback = "Unknown"): string {
  return paymentMethodLabels[method] ?? fallback;
}

export const maintenancePriorityLabels: Record<number, string> = {
  1: "Low",
  2: "Medium",
  3: "High",
  4: "Urgent",
};

export function maintenancePriorityLabel(priority: number): string {
  return maintenancePriorityLabels[priority] ?? `Priority ${priority}`;
}

export const maintenanceStatusLabels: Record<number, string> = {
  1: "Open",
  2: "In progress",
  3: "On hold",
  4: "Resolved",
  5: "Closed",
};

export function maintenanceStatusLabel(status: number): string {
  return maintenanceStatusLabels[status] ?? `Status ${status}`;
}

export function agreementStatusLabel(status: string): string {
  return status === "PendingSignature" ? "Pending signature" : status;
}

export const leaseTenantRoleLabels: Record<number, string> = {
  1: "Primary",
  2: "Co-signer",
  3: "Occupant",
};

export function leaseTenantRoleLabel(role: number): string {
  return leaseTenantRoleLabels[role] ?? `Role ${role}`;
}

export const chargeTypeLabels: Record<number, string> = {
  1: "Rent",
  2: "Late fee",
  3: "Utility",
  4: "Pet fee",
  5: "Deposit",
  6: "Deposit refund",
  7: "Other",
};

export function chargeTypeLabel(type: number): string {
  return chargeTypeLabels[type] ?? `Charge ${type}`;
}

export const invoiceStatusLabels: Record<number, string> = {
  1: "Open",
  2: "Partially paid",
  3: "Paid",
  4: "Void",
};

export function invoiceStatusLabel(status: number): string {
  return invoiceStatusLabels[status] ?? `Status ${status}`;
}
