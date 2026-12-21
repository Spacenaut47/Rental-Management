import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { makeStore } from "./test/utils";

describe("App", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("bootstraps session state via /auth/refresh on mount", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/auth/refresh")) {
        return new Response(
          JSON.stringify({
            accessToken: "boot-token",
            expiresAtUtc: "2027-01-01T00:00:00Z",
            userId: 1,
            username: "admin",
            email: "admin@local.test",
            role: 1,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          properties: 0,
          tenants: 0,
          units: 0,
          occupiedUnits: 0,
          activeLeases: 0,
          openMaintenance: 0,
          totalPayments: 0,
          monthlyRent: 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const store = makeStore({ token: null, user: null, initialized: false });
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/login"]}>
          <App />
        </MemoryRouter>
      </Provider>,
    );

    await waitFor(() => expect(store.getState().auth.initialized).toBe(true));
    expect(store.getState().auth.token).toBe("boot-token");
    expect(await screen.findByRole("heading", { name: "Login" })).toBeInTheDocument();
  });
});
