import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSelection } from "./useSelection";

describe("useSelection", () => {
  it("toggles, selects all and clears", () => {
    const { result } = renderHook(() => useSelection("a"));

    act(() => result.current.toggle(1));
    act(() => result.current.toggle(2));
    expect([...result.current.selected]).toEqual([1, 2]);

    act(() => result.current.toggle(1));
    expect([...result.current.selected]).toEqual([2]);

    act(() => result.current.selectAll([4, 5, 6]));
    expect(result.current.selected.size).toBe(3);

    act(() => result.current.clear());
    expect(result.current.selected.size).toBe(0);
  });

  it("drops the selection when the reset key changes", () => {
    const { result, rerender } = renderHook(({ key }) => useSelection(key), {
      initialProps: { key: "page-1" },
    });

    act(() => result.current.selectAll([1, 2, 3]));
    expect(result.current.selected.size).toBe(3);

    rerender({ key: "page-2" });
    expect(result.current.selected.size).toBe(0);

    act(() => result.current.toggle(9));
    expect([...result.current.selected]).toEqual([9]);
  });

  it("keeps the selection while the reset key is unchanged", () => {
    const { result, rerender } = renderHook(({ key }) => useSelection(key), {
      initialProps: { key: "same" },
    });

    act(() => result.current.selectAll([1, 2]));
    rerender({ key: "same" });

    expect(result.current.selected.size).toBe(2);
  });
});
