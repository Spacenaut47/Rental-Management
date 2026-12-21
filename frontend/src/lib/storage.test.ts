import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAuth } from "./storage";

describe("auth storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("clears legacy persisted credentials", () => {
    localStorage.setItem("rm_token", "legacy-token");
    localStorage.setItem("rm_user", JSON.stringify({ userId: 1 }));

    clearAuth();

    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(localStorage.getItem("rm_user")).toBeNull();
  });

  it("does not throw when storage is unavailable", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    expect(() => clearAuth()).not.toThrow();
    expect(warn).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
