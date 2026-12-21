import { afterEach, describe, expect, it, vi } from "vitest";
import { store } from "../app/store";
import { logout, setCredentials } from "../features/auth/authSlice";
import { authApi } from "./endpoints/authApi";
import { propertiesApi } from "./endpoints/propertiesApi";

const adminUser = {
  userId: 1,
  username: "admin",
  email: "admin@local.test",
  role: "Admin" as const,
};

function urlOf(input: RequestInfo | URL): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

describe("baseApi", () => {
  afterEach(() => {
    store.dispatch(logout());
    vi.unstubAllGlobals();
  });

  it("transparently refreshes once on 401 and retries with the rotated token", async () => {
    const authHeadersSeen: Array<string | null> = [];
    let refreshCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        const authHeader = input instanceof Request ? input.headers.get("Authorization") : null;

        if (url.endsWith("/auth/refresh")) {
          refreshCalls += 1;
          return new Response(
            JSON.stringify({
              accessToken: "fresh-token",
              expiresAtUtc: "2027-01-01T00:00:00Z",
              userId: 1,
              username: "admin",
              email: "admin@local.test",
              role: 1,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        authHeadersSeen.push(authHeader);
        if (authHeader === "Bearer stale-token") {
          return new Response(JSON.stringify({ message: "Token expired" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(
          JSON.stringify({
            id: 1,
            username: "admin",
            email: "admin@local.test",
            role: "Admin",
            createdAt: "2026-01-01T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    store.dispatch(setCredentials({ token: "stale-token", user: adminUser }));

    const result = await store.dispatch(authApi.endpoints.me.initiate()).unwrap();

    expect(result.username).toBe("admin");
    expect(refreshCalls).toBe(1);
    expect(authHeadersSeen).toEqual(["Bearer stale-token", "Bearer fresh-token"]);
    expect(store.getState().auth.token).toBe("fresh-token");
  });

  it("deduplicates concurrent 401 refreshes into a single /auth/refresh request", async () => {
    let refreshCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        const authHeader = input instanceof Request ? input.headers.get("Authorization") : null;

        if (url.endsWith("/auth/refresh")) {
          refreshCalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 15));
          return new Response(
            JSON.stringify({
              accessToken: "rotated-token",
              expiresAtUtc: "2027-01-01T00:00:00Z",
              userId: 1,
              username: "admin",
              email: "admin@local.test",
              role: 1,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        if (authHeader === "Bearer expired-token") {
          return new Response(JSON.stringify({ message: "Expired" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url.includes("/properties")) {
          return new Response(JSON.stringify({ items: [], page: 1, pageSize: 20, total: 0 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(
          JSON.stringify({
            id: 1,
            username: "admin",
            email: "admin@local.test",
            role: "Admin",
            createdAt: "2026-01-01T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    store.dispatch(setCredentials({ token: "expired-token", user: adminUser }));

    const [meResult, propsResult] = await Promise.all([
      store.dispatch(authApi.endpoints.me.initiate()).unwrap(),
      store.dispatch(propertiesApi.endpoints.listProperties.initiate({})).unwrap(),
    ]);

    expect(meResult.username).toBe("admin");
    expect(propsResult.items).toEqual([]);
    expect(refreshCalls).toBe(1);
    expect(store.getState().auth.token).toBe("rotated-token");
  });

  it("logs out and clears cached data when refresh fails after a 401", async () => {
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

    store.dispatch(setCredentials({ token: "stale-token", user: adminUser }));

    await store
      .dispatch(authApi.endpoints.me.initiate())
      .unwrap()
      .catch(() => undefined);

    expect(store.getState().auth.token).toBeNull();
    expect(store.getState().auth.user).toBeNull();
    expect(store.getState().api.queries).toEqual({});
  });

  it("retries at most once and logs out if the retried request also returns 401", async () => {
    let meCalls = 0;
    let refreshCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url.endsWith("/auth/refresh")) {
          refreshCalls += 1;
          return new Response(
            JSON.stringify({
              accessToken: "fresh-token",
              expiresAtUtc: "2027-01-01T00:00:00Z",
              userId: 1,
              username: "admin",
              email: "admin@local.test",
              role: 1,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        meCalls += 1;
        return new Response(JSON.stringify({ message: "Still unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    store.dispatch(setCredentials({ token: "stale-token", user: adminUser }));

    await store
      .dispatch(authApi.endpoints.me.initiate())
      .unwrap()
      .catch(() => undefined);

    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(2);
    expect(store.getState().auth.token).toBeNull();
    expect(store.getState().auth.user).toBeNull();
  });
});
