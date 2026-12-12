import { afterEach, describe, expect, it, vi } from "vitest";
import { store } from "../app/store";
import { logout, setCredentials } from "../features/auth/authSlice";
import { authApi } from "./endpoints/authApi";

describe("baseApi", () => {
  afterEach(() => {
    store.dispatch(logout());
    vi.unstubAllGlobals();
  });

  it("logs out and clears cached data when the API returns 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "Token expired" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    store.dispatch(
      setCredentials({
        token: "stale-token",
        user: {
          userId: 1,
          username: "admin",
          email: "admin@local.test",
          role: "Admin",
        },
      }),
    );

    await store
      .dispatch(authApi.endpoints.me.initiate())
      .unwrap()
      .catch(() => undefined);

    expect(store.getState().auth.token).toBeNull();
    expect(store.getState().auth.user).toBeNull();
    expect(store.getState().api.queries).toEqual({});
  });
});
