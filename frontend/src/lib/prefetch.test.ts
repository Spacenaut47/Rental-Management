import { describe, expect, it, vi } from "vitest";
import type { AppDispatch } from "../app/store";
import { prefetchPropertyDetail, prefetchRoute, prefetchTenantDetail } from "./prefetch";

describe("prefetch", () => {
  it.each([
    "/",
    "/properties",
    "/tenants",
    "/units",
    "/leases",
    "/maintenance",
    "/documents",
    "/invitations",
    "/admin/audit",
  ])("dispatches RTK Query prefetch for %s", (route) => {
    const dispatch = vi.fn() as unknown as AppDispatch;
    prefetchRoute(dispatch, route);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("is a no-op for unmapped routes", () => {
    const dispatch = vi.fn() as unknown as AppDispatch;
    prefetchRoute(dispatch, "/unknown");
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("prefetches property and tenant detail endpoints", () => {
    const dispatch = vi.fn() as unknown as AppDispatch;
    prefetchPropertyDetail(dispatch, 12);
    prefetchTenantDetail(dispatch, 34);
    expect(dispatch).toHaveBeenCalledTimes(2);
  });
});
