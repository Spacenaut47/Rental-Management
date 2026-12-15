import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAuth, loadAuth, saveAuth } from "./storage";
import type { AuthUser } from "../types/auth";

const user: AuthUser = {
  userId: 4,
  username: "alice",
  email: "alice@test.local",
  role: "Manager",
};

describe("auth storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("round-trips the token and user", () => {
    saveAuth("token-123", user);

    expect(loadAuth()).toEqual({ token: "token-123", user });
  });

  it("normalizes a numeric role before persisting", () => {
    saveAuth("token-123", { ...user, role: 1 });

    const stored = JSON.parse(localStorage.getItem("rm_user")!);
    expect(stored.role).toBe("Admin");
    expect(loadAuth().user?.role).toBe("Admin");
  });

  it("returns no user when storage is empty", () => {
    expect(loadAuth()).toEqual({ token: null, user: null });
  });

  it("treats a token with a malformed stored user as signed out", () => {
    localStorage.setItem("rm_token", "token-123");
    localStorage.setItem("rm_user", JSON.stringify({ username: "alice" }));

    expect(loadAuth()).toEqual({ token: null, user: null });
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(localStorage.getItem("rm_user")).toBeNull();
  });

  it("treats a token without a stored user as signed out", () => {
    localStorage.setItem("rm_token", "token-123");

    expect(loadAuth()).toEqual({ token: null, user: null });
    expect(localStorage.getItem("rm_token")).toBeNull();
  });

  it("clears corrupted JSON together with the token", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    localStorage.setItem("rm_token", "token-123");
    localStorage.setItem("rm_user", "{not-json");

    expect(loadAuth()).toEqual({ token: null, user: null });
    expect(localStorage.getItem("rm_user")).toBeNull();
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });

  it("does not throw when storage is unavailable", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    expect(() => saveAuth("token-123", user)).not.toThrow();
    expect(warn).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("clears both stored values", () => {
    saveAuth("token-123", user);
    clearAuth();

    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(localStorage.getItem("rm_user")).toBeNull();
  });
});
