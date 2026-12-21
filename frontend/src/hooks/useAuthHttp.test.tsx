import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import useAuthHttp from "./useAuthHttp";
import { authState, makeStore } from "../test/utils";

function setup(withAuth = true) {
  const store = makeStore(withAuth ? authState("Admin") : undefined);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const { result } = renderHook(() => useAuthHttp(), { wrapper });
  return { store, http: result.current };
}

function stubFetch(status: number) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    void input;
    return new Response(status === 200 ? "ok" : null, { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("useAuthHttp", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("attaches the bearer token", async () => {
    const fetchMock = stubFetch(200);
    const { http } = setup();

    await http({ url: "/exports/properties", responseType: "text" });

    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("refreshes the token once on 401 and retries the request", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const req = input as Request;
      if (req.url.endsWith("/auth/refresh")) {
        return new Response(
          JSON.stringify({
            accessToken: "refreshed-token",
            expiresAtUtc: "2027-01-01T00:00:00Z",
            userId: 1,
            username: "admin",
            email: "admin@local.test",
            role: 1,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (req.headers.get("Authorization") === "Bearer test-token") {
        return new Response(null, { status: 401 });
      }

      return new Response("csv-data", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { store, http } = setup();
    const response = await http<string>({ url: "/exports/properties", responseType: "text" });

    expect(response.data).toBe("csv-data");
    expect(store.getState().auth.token).toBe("refreshed-token");
  });

  it("logs the user out when refresh fails after a 401", async () => {
    stubFetch(401);
    const { store, http } = setup();

    await expect(http({ url: "/exports/properties" })).rejects.toMatchObject({
      response: { status: 401 },
    });

    expect(store.getState().auth.token).toBeNull();
  });

  it("does not dispatch logout for anonymous requests", async () => {
    stubFetch(401);
    const { store, http } = setup(false);

    await expect(http({ url: "/anything" })).rejects.toBeTruthy();

    expect(store.getState().auth.token).toBeNull();
  });
});
