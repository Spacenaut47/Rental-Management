import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import Navbar from "./Navbar";
import { authState, renderWithProviders } from "../../test/utils";

describe("Navbar", () => {
  it("shows login and registration links when signed out", () => {
    renderWithProviders(<Navbar />, { auth: { token: null, user: null } });

    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/overview");
    expect(screen.getByRole("link", { name: "Login" }).querySelector("svg")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Accept invitation" }).querySelector("svg"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Logout" })).not.toBeInTheDocument();
  });

  it("shows the signed-in user and a logout button", () => {
    renderWithProviders(<Navbar />, { auth: authState("Admin") });

    expect(screen.getByText("Hi, admin")).toBeInTheDocument();
    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "Properties" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Logout" }).querySelector("svg")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Login" })).not.toBeInTheDocument();
  });

  it("shows the live IST clock for signed-out and signed-in users", () => {
    const signedOut = renderWithProviders(<Navbar />, { auth: { token: null, user: null } });
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/\d{1,2}:\d{2}(:\d{2})?\s(AM|PM)/);
    signedOut.unmount();

    renderWithProviders(<Navbar />, { auth: authState("Admin") });
    expect(screen.getByRole("timer")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/IST/);
  });

  it("shows account details and sign out in the user menu", async () => {
    const { store, user } = renderWithProviders(<Navbar />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: /Hi, admin/ }));

    expect(await screen.findByText("admin@local.test")).toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(store.getState().auth).toEqual({ token: null, user: null });
  });

  it("signs the user out when logout is clicked", async () => {
    const { store, user } = renderWithProviders(<Navbar />, { auth: authState("Manager") });

    await user.click(screen.getByRole("button", { name: "Logout" }));

    expect(store.getState().auth).toEqual({ token: null, user: null });
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(screen.getByRole("link", { name: "Login" })).toBeInTheDocument();
  });

  it("opens the mobile navigation drawer for signed-in users", async () => {
    const { user } = renderWithProviders(<Navbar />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));

    const dialog = screen.getByRole("dialog", { name: "Navigation" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Units" })).toHaveAttribute("href", "/units");
    expect(screen.getByRole("link", { name: "Audit" })).toHaveAttribute("href", "/admin/audit");

    await user.click(screen.getByRole("link", { name: "Units" }));
    expect(screen.queryByRole("dialog", { name: "Navigation" })).not.toBeInTheDocument();
  });
});
