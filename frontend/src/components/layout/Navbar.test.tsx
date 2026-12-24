import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import Navbar from "./Navbar";
import {
  getKeyboardShortcutsEnabled,
  setKeyboardShortcutsEnabled,
} from "../../hooks/useKeyboardShortcuts";
import { authState, renderWithProviders } from "../../test/utils";

describe("Navbar", () => {
  beforeEach(() => {
    setKeyboardShortcutsEnabled(true);
  });

  afterEach(() => {
    setKeyboardShortcutsEnabled(true);
    vi.unstubAllGlobals();
  });

  const requestUrl = (input: RequestInfo | URL): string =>
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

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
    const fetchMock = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(
      async () => new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { store, user } = renderWithProviders(<Navbar />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: /Hi, admin/ }));

    expect(await screen.findByText("admin@local.test")).toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();

    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await waitFor(() =>
      expect(store.getState().auth).toEqual({ token: null, user: null, initialized: true }),
    );
    const logoutCalls = fetchMock.mock.calls.filter(([input]) =>
      requestUrl(input).endsWith("/auth/logout"),
    );
    expect(logoutCalls).toHaveLength(1);
  });

  it("signs the user out when logout is clicked", async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(
      async () => new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { store, user } = renderWithProviders(<Navbar />, { auth: authState("Manager") });

    await user.click(screen.getByRole("button", { name: "Logout" }));

    await waitFor(() =>
      expect(store.getState().auth).toEqual({ token: null, user: null, initialized: true }),
    );
    expect(localStorage.getItem("rm_token")).toBeNull();
    expect(screen.getByRole("link", { name: "Login" })).toBeInTheDocument();
    const logoutCalls = fetchMock.mock.calls.filter(([input]) =>
      requestUrl(input).endsWith("/auth/logout"),
    );
    expect(logoutCalls).toHaveLength(1);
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

  it("ignores keyboard shortcuts when signed out", () => {
    renderWithProviders(<Navbar />, { auth: { token: null, user: null } });

    fireEvent.keyDown(window, { key: "?" });

    expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).not.toBeInTheDocument();
  });

  it("opens the shortcuts dialog for staff, disables shortcuts from it, and restores focus", async () => {
    const { user } = renderWithProviders(
      <>
        <button type="button">Trigger</button>
        <Navbar />
      </>,
      { auth: authState("Admin") },
    );
    const trigger = screen.getByRole("button", { name: "Trigger" });
    trigger.focus();

    fireEvent.keyDown(window, { key: "?" });

    const dialog = await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
    expect(within(dialog).getByText("Go to Properties")).toBeInTheDocument();
    const checkbox = within(dialog).getByRole("checkbox", {
      name: "Enable ? and g shortcuts",
    });
    expect(checkbox).toBeChecked();

    await user.click(checkbox);
    expect(getKeyboardShortcutsEnabled()).toBe(false);

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.keyDown(window, { key: "?" });
    expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).not.toBeInTheDocument();
  });

  it("shows only static shortcuts to tenants", async () => {
    renderWithProviders(<Navbar />, { auth: authState("Tenant") });

    fireEvent.keyDown(window, { key: "?" });

    const dialog = await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
    expect(within(dialog).getByText("Open keyboard shortcuts")).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Go to /)).not.toBeInTheDocument();
  });
});
