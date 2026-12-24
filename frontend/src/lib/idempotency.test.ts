import { describe, expect, it, vi } from "vitest";
import { newIdempotencyKey } from "./idempotency";

describe("newIdempotencyKey", () => {
  it("returns unique non-empty keys", () => {
    const a = newIdempotencyKey();
    const b = newIdempotencyKey();
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });

  it("falls back to getRandomValues when randomUUID is unavailable", () => {
    const orig = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const key = newIdempotencyKey();
      expect(key).toMatch(/^pay-\d+-/);
    } finally {
      Object.defineProperty(crypto, "randomUUID", {
        value: orig,
        configurable: true,
        writable: true,
      });
    }
    vi.restoreAllMocks();
  });
});
