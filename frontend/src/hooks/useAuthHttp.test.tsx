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

  it("logs the user out when the API answers 401", async () => {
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
