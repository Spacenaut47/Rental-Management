export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  return `pay-${Date.now()}-${bytes[0].toString(36)}-${bytes[1].toString(36)}`;
}
