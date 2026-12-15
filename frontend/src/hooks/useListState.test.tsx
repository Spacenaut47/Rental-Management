import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import useListState from "./useListState";

type Filters = { leaseId?: number; status?: string };

const defaults = {
  pageSize: 20,
  sortBy: "id",
  sortDir: "desc" as const,
  filters: { leaseId: undefined, status: undefined } as Filters,
};

function setup(initial: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>
  );
  return renderHook(() => ({ list: useListState<Filters>(defaults), location: useLocation() }), {
    wrapper,
  });
}

describe("useListState", () => {
  it("reads state from the URL with defaults", () => {
    const { result } = setup("/payments?page=3&search=abc&leaseId=7");

    expect(result.current.list.page).toBe(3);
    expect(result.current.list.search).toBe("abc");
    expect(result.current.list.sortBy).toBe("id");
    expect(result.current.list.filters.leaseId).toBe(7);
  });

  it("keeps search and sort when a filter patch omits them", () => {
    const { result } = setup("/payments?page=4&search=abc&sortBy=amount&sortDir=asc");

    act(() => result.current.list.applyFilters({ filters: { leaseId: 9 } }));

    const params = new URLSearchParams(result.current.location.search);
    expect(params.get("page")).toBe("1");
    expect(params.get("search")).toBe("abc");
    expect(params.get("sortBy")).toBe("amount");
    expect(params.get("sortDir")).toBe("asc");
    expect(params.get("leaseId")).toBe("9");
  });

  it("removes a filter that is explicitly patched to undefined", () => {
    const { result } = setup("/payments?leaseId=7&status=open");

    act(() => result.current.list.applyFilters({ filters: { leaseId: undefined } }));

    const params = new URLSearchParams(result.current.location.search);
    expect(params.has("leaseId")).toBe(false);
    expect(params.get("status")).toBe("open");
  });

  it("resets everything back to defaults when filters are cleared", () => {
    const { result } = setup("/payments?page=4&search=abc&sortBy=amount&sortDir=asc&leaseId=7");

    act(() => result.current.list.clearFilters());

    const params = new URLSearchParams(result.current.location.search);
    expect(params.get("page")).toBe("1");
    expect(params.has("search")).toBe(false);
    expect(params.get("sortBy")).toBe("id");
    expect(params.get("sortDir")).toBe("desc");
    expect(params.has("leaseId")).toBe(false);
  });
});
