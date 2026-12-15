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
