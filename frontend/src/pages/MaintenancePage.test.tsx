import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import MaintenancePage from "./MaintenancePage";
import { paged, stubApi } from "../test/apiStub";
import { authState, renderWithProviders } from "../test/utils";
import {
  stubObjectUrls,
  dialogClosed,
  requestUrl,
  pngPhoto,
  property,
  unit,
  maintenance,
  selectFilter,
} from "./pagesTestFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MaintenancePage", () => {
  it("filters, creates, edits, updates and deletes maintenance requests", async () => {
    stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();

    await selectFilter(user, "Property", "#1 — Alpha Property");
    await selectFilter(user, "Unit", "#1 — 2A");
    await user.type(screen.getByRole("searchbox", { name: "Search" }), "Leak");
    expect(screen.getByText("Property: #1 — Alpha Property")).toBeInTheDocument();
    expect(screen.getByText("Unit: #1 — 2A")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add request" }));
    expect(
      await screen.findByRole("dialog", { name: "Create maintenance request" }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Title"), "Broken heater");
    await user.click(screen.getByRole("button", { name: "Create maintenance request" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit request 1" }));
    expect(
      await screen.findByRole("dialog", { name: "Edit maintenance request" }),
    ).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Fixed tap");
    await user.click(screen.getByRole("button", { name: "Save maintenance request" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Mark request 1 in progress" }));
    await user.click(screen.getByRole("button", { name: "Mark request 1 resolved" }));

    await user.click(screen.getByRole("button", { name: "Delete request 1" }));
    await user.click(screen.getByRole("button", { name: "Confirm delete" }));
    await dialogClosed();
  });

  it("toggles maintenance views, keeps active filters, and persists the choice", async () => {
    const fetchMock = stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const { user, unmount } = renderWithProviders(<MaintenancePage />, {
      auth: authState("Admin"),
      route: "/maintenance?propertyId=1&unitId=1&search=Leak",
    });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true");
    expect(await screen.findByText("Property: #1 — Alpha Property")).toBeInTheDocument();
    expect(await screen.findByText("Unit: #1 — 2A")).toBeInTheDocument();
    expect(screen.getByText("Search: Leak")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search" })).toHaveValue("Leak");

    await user.click(screen.getByRole("radio", { name: "Board" }));

    expect(await screen.findByRole("region", { name: "Maintenance board" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Maintenance requests" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Board" })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("rm_maintenance_view")).toBe("board");
    expect(screen.getByText("Search: Leak")).toBeInTheDocument();
    expect(screen.getByText("Property: #1 — Alpha Property")).toBeInTheDocument();
    expect(screen.getByText("Unit: #1 — 2A")).toBeInTheDocument();

    const open = screen.getByRole("region", { name: "Open column" });
    expect(
      within(open).getByRole("article", { name: "Request #1: Leaking tap" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      const listRequest = [...fetchMock.mock.calls]
        .reverse()
        .map(([input]) => requestUrl(input))
        .find((url) => url.includes("/api/maintenance?"));
      expect(listRequest).toBeDefined();
      const query = new URL(listRequest ?? "").searchParams;
      expect(query.get("search")).toBe("Leak");
      expect(query.get("propertyId")).toBe("1");
      expect(query.get("unitId")).toBe("1");
    });

    unmount();
    renderWithProviders(<MaintenancePage />, {
      auth: authState("Admin"),
      route: "/maintenance",
    });
    expect(await screen.findByRole("region", { name: "Maintenance board" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Board" })).toHaveAttribute("aria-checked", "true");
  });

  it("shows request photos in the board details sheet without opening the editor", async () => {
    stubObjectUrls();
    const attachment = {
      id: 3,
      maintenanceRequestId: 1,
      fileName: "leak.png",
      contentType: "image/png",
      sizeBytes: 2048,
      uploadedBy: "tenant",
      createdAtUtc: "2026-03-01T00:00:00Z",
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(requestUrl(input), "http://localhost").pathname;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (path === "/api/maintenance/1/attachments") return json([attachment]);
      if (path === "/api/maintenance/1/attachments/3") {
        return new Response(
          new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }),
          {
            status: 200,
            headers: { "Content-Type": "image/png" },
          },
        );
      }
      if (path.startsWith("/api/maintenance")) return json(paged([maintenance]));
      if (path.startsWith("/api/properties")) return json(paged([property]));
      if (path.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    await user.click(screen.getByRole("radio", { name: "Board" }));
    const open = await screen.findByRole("region", { name: "Open column" });
    await user.click(within(open).getByRole("button", { name: "Inspect request 1: Leaking tap" }));

    const sheet = await screen.findByRole("dialog", { name: /Request #1 . Leaking tap/ });
    expect(await within(sheet).findByText("leak.png")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(sheet).getByRole("button", { name: "View photo leak.png" })).toBeEnabled(),
    );
    // The board sheet is read-only; upload and delete stay in the editor sheet.
    expect(within(sheet).queryByText("choose a file")).not.toBeInTheDocument();
    expect(
      within(sheet).queryByRole("button", { name: "Delete photo leak.png" }),
    ).not.toBeInTheDocument();
  });

  it("falls back to the list view and still toggles when web storage is unavailable", async () => {
    stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    try {
      const { user } = renderWithProviders(<MaintenancePage />, {
        auth: authState("Admin"),
      });
      expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true");

      await user.click(screen.getByRole("radio", { name: "Board" }));
      expect(await screen.findByRole("region", { name: "Maintenance board" })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Board" })).toHaveAttribute("aria-checked", "true");
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it("moves maintenance requests from the board and refreshes the cached list", async () => {
    const mutable = { ...maintenance };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const raw = requestUrl(input);
      const parsed = new URL(raw, "http://localhost");
      const url = parsed.pathname + parsed.search;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (url.startsWith("/api/maintenance/1") && request.method === "PUT") {
        const body = (await request.clone().json()) as { status: number };
        mutable.status = body.status;
        return json(mutable);
      }
      if (url.startsWith("/api/maintenance")) return json(paged([{ ...mutable }]));
      if (url.startsWith("/api/properties")) return json(paged([property]));
      if (url.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user, store } = renderWithProviders(<MaintenancePage />, {
      auth: authState("Admin"),
    });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Board" }));

    const open = await screen.findByRole("region", { name: "Open column" });
    const card = within(open).getByRole("article", { name: "Request #1: Leaking tap" });
    await user.click(
      within(card).getByRole("button", { name: "Move to another status for request 1" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Move to Resolved" }));

    const resolved = screen.getByRole("region", { name: "Resolved column" });
    await waitFor(() => {
      expect(
        within(resolved).getByRole("article", { name: "Request #1: Leaking tap" }),
      ).toBeInTheDocument();
    });

    await waitFor(() => {
      const put = fetchMock.mock.calls.find(([input]) => {
        const request = input as Request;
        return request.method === "PUT" && requestUrl(input).includes("/api/maintenance/1");
      });
      expect(put).toBeDefined();
    });
    expect(
      store
        .getState()
        .toasts.some(
          (toast) => toast.kind === "success" && toast.message === "Request status updated",
        ),
    ).toBe(true);

    await waitFor(() => {
      const listRequests = fetchMock.mock.calls.filter(([input]) => {
        const request = input as Request;
        return request.method === "GET" && requestUrl(input).includes("/api/maintenance?");
      });
      expect(listRequests.length).toBeGreaterThanOrEqual(2);
    });

    await user.click(screen.getByRole("radio", { name: "List" }));
    const table = await screen.findByRole("table", { name: "Maintenance requests" });
    expect(within(table).getAllByText("Resolved").length).toBeGreaterThan(0);
  });

  it("lets Staff open a read-only photos sheet and manage attachments", async () => {
    stubObjectUrls();
    let attachmentList = [
      {
        id: 3,
        maintenanceRequestId: 1,
        fileName: "leak.png",
        contentType: "image/png",
        sizeBytes: 2048,
        uploadedBy: "admin",
        createdAtUtc: "2026-03-01T00:00:00Z",
      },
    ];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const path = new URL(requestUrl(input), "http://localhost").pathname;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      const blob = () =>
        new Response(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });

      if (path === "/api/maintenance/1/attachments" && request.method === "POST") {
        const created = {
          id: 4,
          maintenanceRequestId: 1,
          fileName: "new.png",
          contentType: "image/png",
          sizeBytes: 4,
          uploadedBy: "staff",
          createdAtUtc: "2026-03-02T00:00:00Z",
        };
        attachmentList = [...attachmentList, created];
        return json(created, 201);
      }
      if (path === "/api/maintenance/1/attachments/3" && request.method === "DELETE") {
        attachmentList = attachmentList.filter((item) => item.id !== 3);
        return new Response(null, { status: 204 });
      }
      if (path.startsWith("/api/maintenance/1/attachments/") && request.method === "GET") {
        return blob();
      }
      if (path === "/api/maintenance/1/attachments" && request.method === "GET") {
        return json(attachmentList);
      }
      if (path.startsWith("/api/maintenance")) return json(paged([maintenance]));
      if (path.startsWith("/api/properties")) return json(paged([property]));
      if (path.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Staff") });

    const photosButton = await screen.findByRole("button", {
      name: "View photos for request 1",
    });
    expect(screen.queryByRole("button", { name: "Edit request 1" })).not.toBeInTheDocument();
    await user.click(photosButton);

    const dialog = await screen.findByRole("dialog", { name: "Maintenance request photos" });
    expect(
      within(dialog).getByText("View and manage photos attached to this request."),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Title")).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Save maintenance request" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog)
        .getAllByRole("button", { name: "Close" })
        .some((button) => button.textContent === "Close"),
    ).toBe(true);
    expect(await within(dialog).findByText("leak.png")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "View photo leak.png" })).toBeEnabled(),
    );

    fireEvent.change(within(dialog).getByLabelText("choose a file"), {
      target: { files: [pngPhoto("new.png")] },
    });
    expect(await within(dialog).findByText("new.png")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Delete photo leak.png" }));
    await waitFor(() =>
      expect(
        within(dialog).queryByRole("button", { name: "View photo leak.png" }),
      ).not.toBeInTheDocument(),
    );
    expect(within(dialog).getByText("new.png")).toBeInTheDocument();
  });

  it("shows a loading state instead of the previous request's photos while switching requests", async () => {
    stubObjectUrls();
    let resolveSecond: ((response: Response) => void) | undefined;
    const firstAttachment = {
      id: 3,
      maintenanceRequestId: 1,
      fileName: "first.png",
      contentType: "image/png",
      sizeBytes: 2048,
      uploadedBy: "admin",
      createdAtUtc: "2026-03-01T00:00:00Z",
    };
    const secondAttachment = {
      id: 4,
      maintenanceRequestId: 2,
      fileName: "second.png",
      contentType: "image/png",
      sizeBytes: 2048,
      uploadedBy: "admin",
      createdAtUtc: "2026-03-02T00:00:00Z",
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const request = input as Request;
      const path = new URL(requestUrl(input), "http://localhost").pathname;
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });

      if (path === "/api/maintenance/1/attachments") return json([firstAttachment]);
      if (path === "/api/maintenance/2/attachments") {
        return new Promise<Response>((resolve) => {
          resolveSecond = resolve;
        });
      }
      if (path.includes("/attachments/") && request.method === "GET") {
        return new Response(
          new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }),
          { status: 200, headers: { "Content-Type": "image/png" } },
        );
      }
      if (path.startsWith("/api/maintenance")) {
        return json(paged([maintenance, { ...maintenance, id: 2, title: "Broken heater" }]));
      }
      if (path.startsWith("/api/properties")) return json(paged([property]));
      if (path.startsWith("/api/units")) return json(paged([unit]));
      return json({ message: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { user } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit request 1" }));
    const firstDialog = await screen.findByRole("dialog", { name: "Edit maintenance request" });
    expect(await within(firstDialog).findByText("first.png")).toBeInTheDocument();
    await user.click(within(firstDialog).getByRole("button", { name: "Cancel" }));
    await dialogClosed();

    await user.click(screen.getByRole("button", { name: "Edit request 2" }));
    const secondDialog = await screen.findByRole("dialog", { name: "Edit maintenance request" });
    expect(within(secondDialog).getByText("Loading photos…")).toBeInTheDocument();
    expect(within(secondDialog).queryByText("first.png")).not.toBeInTheDocument();

    expect(resolveSecond).toBeDefined();
    resolveSecond?.(
      new Response(JSON.stringify([secondAttachment]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await within(secondDialog).findByText("second.png")).toBeInTheDocument();
    expect(within(secondDialog).queryByText("first.png")).not.toBeInTheDocument();
  });
  it("marks selected maintenance requests in progress", async () => {
    const fetchMock = stubApi({
      "/api/maintenance": paged([maintenance]),
      "/api/maintenance/1": maintenance,
      "/api/properties": paged([property]),
      "/api/units": paged([unit]),
    });
    const { user, store } = renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByRole("button", { name: "Edit request 1" })).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select request 1" }));
    await user.click(screen.getByRole("button", { name: "Mark selected in progress" }));

    await waitFor(() => {
      const update = fetchMock.mock.calls.find(
        ([input]) =>
          (input as Request).method === "PUT" && requestUrl(input).includes("/api/maintenance/1"),
      );
      expect(update).toBeDefined();
      expect(
        store.getState().toasts.some((toast) => toast.message === "1 request marked in progress"),
      ).toBe(true);
    });
  });
  it("renders enriched maintenance codes/labels and fallbacks when lookup lists are empty", async () => {
    stubApi({
      "/api/maintenance": paged([
        {
          ...maintenance,
          code: "MNT-001",
          propertyName: "Alpha Property",
          unitNumber: "2A",
        },
        {
          ...maintenance,
          id: 2,
          unitId: undefined,
          title: "Broken gate",
        },
      ]),
      "/api/properties": paged([]),
      "/api/units": paged([]),
    });

    renderWithProviders(<MaintenancePage />, { auth: authState("Admin") });

    expect(await screen.findByText(/MNT-001/)).toBeInTheDocument();
    expect(screen.getByText(/Alpha Property/)).toBeInTheDocument();
    expect(screen.getByText(/Unit 2A/)).toBeInTheDocument();
    expect(screen.getByText(/Property #1/)).toBeInTheDocument();
  });
});
