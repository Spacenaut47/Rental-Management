import { describe, expect, it } from "vitest";
import reducer, { toastAdded, toastDismissed } from "./toastSlice";

describe("toastSlice", () => {
  it("adds and dismisses toasts", () => {
    const withToast = reducer(undefined, toastAdded("Saved", "success"));
    expect(withToast).toHaveLength(1);
    expect(withToast[0]).toMatchObject({ message: "Saved", kind: "success" });

    const dismissed = reducer(withToast, toastDismissed(withToast[0].id));
    expect(dismissed).toHaveLength(0);
  });

  it("defaults to an informational toast with a unique id", () => {
    const first = reducer(undefined, toastAdded("One"));
    const second = reducer(first, toastAdded("Two"));

    expect(first[0].kind).toBe("info");
    expect(second[1].id).not.toBe(second[0].id);
  });
});
