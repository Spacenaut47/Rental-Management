import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../types/auth";
import authReducer, { logout, setCredentials, setInitialized } from "./authSlice";

const user: AuthUser = {
  userId: 1,
  username: "admin",
  email: "admin@local.test",
  role: "Admin",
};

describe("authSlice", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts uninitialized with no credentials and clears legacy localStorage", async () => {
    localStorage.setItem("rm_token", "legacy-token");
    localStorage.setItem("rm_user", JSON.stringify(user));
    vi.resetModules();

    const { default: freshReducer } = await import("./authSlice");
    const state = freshReducer(undefined, { type: "@@INIT" });

    expect(state).toEqual({ token: null, user: null, initialized: false });
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(localStorage.getItem("rm_user")).toBeNull();
  });

  it("stores credentials in memory only without writing to localStorage", () => {
    const state = authReducer(
      { token: null, user: null, initialized: false },
      setCredentials({ token: "token-123", user }),
    );

    expect(state).toEqual({ token: "token-123", user, initialized: true });
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(localStorage.getItem("rm_user")).toBeNull();
  });

  it("clears memory and any legacy localStorage values on logout", () => {
    const signedIn = authReducer(
      { token: null, user: null, initialized: false },
      setCredentials({ token: "token-123", user }),
    );
    localStorage.setItem("rm_token", "stale");
    localStorage.setItem("rm_user", "stale");

    expect(authReducer(signedIn, logout())).toEqual({
      token: null,
      user: null,
      initialized: true,
    });
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(localStorage.getItem("rm_user")).toBeNull();
  });

  it("marks session initialized without discarding active credentials", () => {
    const signedIn = { token: "token-123", user, initialized: false };
    expect(authReducer(signedIn, setInitialized())).toEqual({
      token: "token-123",
      user,
      initialized: true,
    });
  });
});
