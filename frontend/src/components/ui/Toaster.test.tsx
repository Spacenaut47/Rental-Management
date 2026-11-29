import { describe, expect, it } from "vitest";
import { act, screen } from "@testing-library/react";
import { toastAdded } from "../../features/toasts/toastSlice";
import { renderWithProviders } from "../../test/utils";
import Toaster from "./Toaster";

describe("Toaster", () => {
  it("shows success toasts and dismisses them on request", async () => {
    const { store, user } = renderWithProviders(<Toaster />);
    act(() => {
      store.dispatch(toastAdded("Property saved", "success"));
    });

    expect(screen.getByRole("status")).toHaveTextContent("Property saved");

    await user.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("exposes errors as alerts", () => {
    const { store } = renderWithProviders(<Toaster />);
    act(() => {
      store.dispatch(toastAdded("Request failed", "error"));
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Request failed");
  });
});
