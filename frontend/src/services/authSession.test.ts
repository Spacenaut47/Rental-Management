import { afterEach, describe, expect, it, vi } from "vitest";
import { makeStore } from "../test/utils";
import { bootstrapSession, logoutSession, refreshAccessToken } from "./authSession";

describe("authSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("bootstraps session state via /auth/refresh and clears legacy storage", async () => {
    localStorage.setItem("rm_token", "legacy");
    localStorage.setItem("rm_user", "legacy");

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              accessToken: "bootstrapped-token",
              expiresAtUtc: "2027-01-01T00:00:00Z",
              userId: 2,
              username: "manager",
              email: "manager@local.test",
              role: 2,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    const store = makeStore({ token: null, user: null, initialized: false });
    await bootstrapSession(store.dispatch, () => store.getState().auth);

    expect(store.getState().auth).toEqual({
      token: "bootstrapped-token",
      user: {
        userId: 2,
        username: "manager",
        email: "manager@local.test",
        role: "Manager",
      },
      initialized: true,
    });
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(localStorage.getItem("rm_user")).toBeNull();
  });

  it("marks session initialized when bootstrap refresh fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );

    const store = makeStore({ token: null, user: null, initialized: false });
    await bootstrapSession(store.dispatch, () => store.getState().auth);

    expect(store.getState().auth).toEqual({
      token: null,
      user: null,
      initialized: true,
    });
  });

  it("reuses an already-rotated token without firing another refresh call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const store = makeStore({
      token: "newer-token",
      user: { userId: 1, username: "admin", email: "admin@local.test", role: "Admin" },
      initialized: true,
    });

    const token = await refreshAccessToken(
      store.dispatch,
      () => store.getState().auth.token,
      "older-token",
    );

    expect(token).toBe("newer-token");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("calls /auth/logout and clears in-memory auth state", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      void input;
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const store = makeStore({
      token: "active-token",
      user: { userId: 1, username: "admin", email: "admin@local.test", role: "Admin" },
      initialized: true,
    });

    await logoutSession(store.dispatch);

    expect(fetchMock).toHaveBeenCalledOnce();
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.url).toContain("/auth/logout");
    expect(store.getState().auth).toEqual({ token: null, user: null, initialized: true });
  });
});
