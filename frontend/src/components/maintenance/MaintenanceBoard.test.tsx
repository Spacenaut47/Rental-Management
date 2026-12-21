import { useState, type Dispatch, type SetStateAction } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { authState, renderWithProviders } from "../../test/utils";
import type { MaintenanceItem } from "../../services/endpoints/maintenanceApi";
import MaintenanceBoard, { type MaintenanceBoardProps } from "./MaintenanceBoard";

const day = 86_400_000;

const items: MaintenanceItem[] = [
  {
    id: 1,
    propertyId: 1,
    unitId: 1,
    title: "Leaking tap",
    description: "Kitchen tap drips",
    priority: 3,
    status: 1,
    createdAtUtc: new Date(Date.now() - 2 * day - 1_000).toISOString(),
  },
  {
    id: 2,
    propertyId: 2,
    title: "Broken window",
    description: null,
    priority: 4,
    status: 2,
    createdAtUtc: new Date().toISOString(),
  },
  {
    id: 3,
    propertyId: 1,
    title: "Repaint hallway",
    priority: 1,
    status: 3,
    createdAtUtc: new Date().toISOString(),
  },
  {
    id: 4,
    propertyId: 2,
    title: "Service heater",
    priority: 2,
    status: 4,
    createdAtUtc: new Date().toISOString(),
  },
  {
    id: 5,
    propertyId: 1,
    title: "Fix roof",
    priority: 3,
    status: 5,
    createdAtUtc: new Date().toISOString(),
  },
  {
    id: 6,
    propertyId: 2,
    title: "Loose railing",
    priority: 2,
    status: 1,
    createdAtUtc: new Date().toISOString(),
  },
];

const properties = [
  { id: 1, name: "Alpha Property" },
  { id: 2, name: "Beta Property" },
];
const units = [
  { id: 1, unitNumber: "2A" },
  { id: 2, unitNumber: "3B" },
];

function boardProps(overrides: Partial<MaintenanceBoardProps> = {}): MaintenanceBoardProps {
  return {
    items,
    properties,
    units,
    canUpdate: true,
    onStatusChange: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("MaintenanceBoard", () => {
  it("groups requests into the five backend status columns and inspects a card", async () => {
    const { user } = renderWithProviders(<MaintenanceBoard {...boardProps()} />, {
      auth: authState("Admin"),
    });

    const columns = ["Open", "In progress", "On hold", "Resolved", "Closed"].map((label) =>
      screen.getByRole("region", { name: `${label} column` }),
    );
    const [open, inProgress, onHold, resolved, closed] = columns;

    expect(
      within(open).getByRole("article", { name: "Request #1: Leaking tap" }),
    ).toBeInTheDocument();
    expect(
      within(open).getByRole("article", { name: "Request #6: Loose railing" }),
    ).toBeInTheDocument();
    expect(within(open).queryByRole("article", { name: /Request #2/ })).not.toBeInTheDocument();
    expect(
      within(inProgress).getByRole("article", { name: "Request #2: Broken window" }),
    ).toBeInTheDocument();
    expect(
      within(onHold).getByRole("article", { name: "Request #3: Repaint hallway" }),
    ).toBeInTheDocument();
    expect(
      within(resolved).getByRole("article", { name: "Request #4: Service heater" }),
    ).toBeInTheDocument();
    expect(
      within(closed).getByRole("article", { name: "Request #5: Fix roof" }),
    ).toBeInTheDocument();

    const tapCard = within(open).getByRole("article", { name: "Request #1: Leaking tap" });
    expect(within(tapCard).getByText("Alpha Property · Unit 2A")).toBeInTheDocument();
    expect(within(tapCard).getByText("High")).toBeInTheDocument();
    expect(within(tapCard).getByText(/2 days ago/)).toBeInTheDocument();

    // Clicking the card body (not just the title button) opens the inspect sheet.
    await user.click(within(tapCard).getByText("Alpha Property · Unit 2A"));

    const sheet = await screen.findByRole("dialog", { name: "Request #1 — Leaking tap" });
    expect(within(sheet).getByText("Kitchen tap drips")).toBeInTheDocument();
    expect(within(sheet).getByText("Alpha Property")).toBeInTheDocument();
    expect(within(sheet).getByText("Unit 2A")).toBeInTheDocument();
    expect(within(sheet).getAllByText("Open").length).toBeGreaterThan(0);
  });

  it("renders the attachments section in the details sheet", async () => {
    const renderAttachments = vi.fn(() => <p>Request photos</p>);
    const { user } = renderWithProviders(
      <MaintenanceBoard {...boardProps({ renderAttachments })} />,
      { auth: authState("Staff") },
    );

    await user.click(screen.getByRole("button", { name: "Inspect request 1: Leaking tap" }));
    const sheet = await screen.findByRole("dialog", { name: /Request #1 . Leaking tap/ });
    expect(within(sheet).getByText("Request photos")).toBeInTheDocument();
    expect(renderAttachments).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });

  it("moves a card optimistically through the keyboard-accessible Move to menu", async () => {
    let resolveMove!: () => void;
    const onStatusChange = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveMove = resolve;
        }),
    );
    const { user, store } = renderWithProviders(
      <MaintenanceBoard {...boardProps({ onStatusChange })} />,
      { auth: authState("Admin") },
    );

    const trigger = screen.getByRole("button", {
      name: "Move to another status for request 1",
    });
    trigger.focus();
    await user.keyboard("{Enter}");

    const moveItem = await screen.findByRole("menuitem", { name: "Move to In progress" });
    moveItem.focus();
    await user.keyboard("{Enter}");

    const inProgress = screen.getByRole("region", { name: "In progress column" });
    await waitFor(() => {
      expect(
        within(inProgress).getByRole("article", { name: "Request #1: Leaking tap" }),
      ).toBeInTheDocument();
    });
    expect(onStatusChange).toHaveBeenCalledTimes(1);
    expect(onStatusChange).toHaveBeenCalledWith(expect.objectContaining({ id: 1, status: 1 }), 2);

    const movedCard = within(inProgress).getByRole("article", {
      name: "Request #1: Leaking tap",
    });
    expect(movedCard).toHaveAttribute("aria-busy", "true");
    expect(within(movedCard).getByText("Updating...")).toBeInTheDocument();

    await act(async () => {
      resolveMove();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(movedCard).not.toHaveAttribute("aria-busy");
    });
    expect(
      store
        .getState()
        .toasts.some(
          (toast) => toast.kind === "success" && toast.message === "Request status updated",
        ),
    ).toBe(true);
  });

  it("rolls back the optimistic move and shows an error toast when the API rejects", async () => {
    const onStatusChange = vi.fn().mockRejectedValue(new Error("Status update failed"));
    const { user, store } = renderWithProviders(
      <MaintenanceBoard {...boardProps({ onStatusChange })} />,
      { auth: authState("Admin") },
    );

    const open = screen.getByRole("region", { name: "Open column" });
    const inProgress = screen.getByRole("region", { name: "In progress column" });
    const card = within(open).getByRole("article", { name: "Request #1: Leaking tap" });

    await user.click(
      within(card).getByRole("button", { name: "Move to another status for request 1" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Move to In progress" }));

    await waitFor(() => {
      expect(
        within(open).getByRole("article", { name: "Request #1: Leaking tap" }),
      ).toBeInTheDocument();
      expect(
        within(inProgress).queryByRole("article", { name: "Request #1: Leaking tap" }),
      ).not.toBeInTheDocument();
    });
    expect(onStatusChange).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(
        store
          .getState()
          .toasts.some(
            (toast) => toast.kind === "error" && toast.message === "Status update failed",
          ),
      ).toBe(true);
    });
  });

  it("moves a card between columns using HTML5 drag and drop", async () => {
    const onStatusChange = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(<MaintenanceBoard {...boardProps({ onStatusChange })} />, {
      auth: authState("Admin"),
    });

    const card = screen.getByRole("article", { name: "Request #1: Leaking tap" });
    const closed = screen.getByRole("region", { name: "Closed column" });
    const dataTransfer = {
      data: {} as Record<string, string>,
      effectAllowed: "all",
      dropEffect: "none",
      setData(type: string, value: string) {
        this.data[type] = value;
      },
      getData(type: string) {
        return this.data[type] ?? "";
      },
    };

    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(closed, { dataTransfer });
    expect(closed.className).toContain("ring-2");
    fireEvent.dragLeave(closed, { dataTransfer, relatedTarget: document.body });
    expect(closed.className).not.toContain("ring-2");
    fireEvent.dragOver(closed, { dataTransfer });
    fireEvent.drop(closed, { dataTransfer });
    fireEvent.dragEnd(card, { dataTransfer });

    await waitFor(() => {
      expect(onStatusChange).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), 5);
    });
    await waitFor(() => {
      expect(
        within(closed).getByRole("article", { name: "Request #1: Leaking tap" }),
      ).toBeInTheDocument();
    });
  });

  it("keeps tickets read-only for roles that cannot update maintenance", () => {
    renderWithProviders(<MaintenanceBoard {...boardProps({ canUpdate: false })} />, {
      auth: authState("Staff"),
    });

    expect(
      screen.queryByRole("button", { name: /Move to another status for request/ }),
    ).not.toBeInTheDocument();
    const card = screen.getByRole("article", { name: "Request #1: Leaking tap" });
    expect(card).toHaveAttribute("draggable", "false");
    const dataTransfer = { setData: vi.fn(), effectAllowed: "", dropEffect: "" };
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(screen.getByRole("region", { name: "Closed column" }), { dataTransfer });
    expect(dataTransfer.setData).not.toHaveBeenCalled();
  });

  it("shows a Photos action to staff who cannot edit requests", async () => {
    const onEdit = vi.fn();
    const { user } = renderWithProviders(
      <MaintenanceBoard {...boardProps({ canUpdate: false, onEdit })} />,
      { auth: authState("Staff") },
    );

    await user.click(screen.getByRole("button", { name: "Inspect request 1: Leaking tap" }));
    const sheet = await screen.findByRole("dialog", { name: /Request #1 . Leaking tap/ });
    const photos = within(sheet).getByRole("button", { name: "View photos for request 1" });
    expect(photos).toHaveTextContent("Photos");
    expect(within(sheet).queryByRole("button", { name: /Edit request/ })).not.toBeInTheDocument();

    await user.click(photos);
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });

  it("does not resurrect a cleared override when a later edit restores the old status", async () => {
    const onStatusChange = vi.fn().mockResolvedValue(undefined);
    let setCurrent!: Dispatch<SetStateAction<MaintenanceItem[]>>;
    function Harness() {
      const [current, setCurrentState] = useState(items);
      setCurrent = setCurrentState;
      return <MaintenanceBoard {...boardProps({ items: current, onStatusChange })} />;
    }
    const { user } = renderWithProviders(<Harness />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: "Move to another status for request 1" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move to In progress" }));

    const inProgress = screen.getByRole("region", { name: "In progress column" });
    await waitFor(() => {
      expect(
        within(inProgress).getByRole("article", { name: "Request #1: Leaking tap" }),
      ).toBeInTheDocument();
    });

    act(() => {
      setCurrent((current) =>
        current.map((item) =>
          item.id === 1 ? { ...item, status: 2, updatedAtUtc: "2026-12-19T00:00:00.000Z" } : item,
        ),
      );
    });
    expect(
      within(inProgress).getByRole("article", { name: "Request #1: Leaking tap" }),
    ).toBeInTheDocument();

    act(() => {
      setCurrent((current) =>
        current.map((item) =>
          item.id === 1 ? { ...item, status: 1, updatedAtUtc: "2026-12-19T00:01:00.000Z" } : item,
        ),
      );
    });

    const open = screen.getByRole("region", { name: "Open column" });
    expect(
      within(open).getByRole("article", { name: "Request #1: Leaking tap" }),
    ).toBeInTheDocument();
    expect(
      within(inProgress).queryByRole("article", { name: "Request #1: Leaking tap" }),
    ).not.toBeInTheDocument();
  });

  it("moves from the inspect sheet and only enables editing after the move reconciles", async () => {
    let resolveMove!: () => void;
    const onStatusChange = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveMove = resolve;
        }),
    );
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    let setCurrent!: Dispatch<SetStateAction<MaintenanceItem[]>>;
    function Harness() {
      const [current, setCurrentState] = useState(items);
      setCurrent = setCurrentState;
      return (
        <MaintenanceBoard
          {...boardProps({
            items: current,
            onStatusChange,
            onEdit,
            onDelete,
          })}
        />
      );
    }
    const { user } = renderWithProviders(<Harness />, { auth: authState("Admin") });

    await user.click(screen.getByRole("button", { name: "Inspect request 1: Leaking tap" }));
    const sheet = await screen.findByRole("dialog", { name: "Request #1 — Leaking tap" });

    await user.click(
      within(sheet).getByRole("button", { name: "Move to another status for request 1" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Move to In progress" }));

    expect(within(sheet).getByRole("button", { name: "Edit request 1" })).toBeDisabled();
    expect(onStatusChange).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveMove();
      await Promise.resolve();
    });
    expect(within(sheet).getByRole("button", { name: "Edit request 1" })).toBeDisabled();

    act(() => {
      setCurrent((current) =>
        current.map((item) =>
          item.id === 1 ? { ...item, status: 2, updatedAtUtc: "2026-12-19T00:00:00.000Z" } : item,
        ),
      );
    });

    await waitFor(() => {
      expect(within(sheet).getByRole("button", { name: "Edit request 1" })).toBeEnabled();
    });
    expect(within(sheet).getAllByText("In progress").length).toBeGreaterThan(0);

    await user.click(within(sheet).getByRole("button", { name: "Edit request 1" }));
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        status: 2,
        updatedAtUtc: "2026-12-19T00:00:00.000Z",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Inspect request 1: Leaking tap" }));
    const reopened = await screen.findByRole("dialog", { name: "Request #1 — Leaking tap" });
    await user.click(within(reopened).getByRole("button", { name: "Delete request 1" }));
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });

  it("handles empty and error states with retry and add actions", async () => {
    const onRetry = vi.fn();
    const onAdd = vi.fn();
    const { unmount } = renderWithProviders(
      <MaintenanceBoard
        {...boardProps({ items: [], isError: true, errorMessage: "Network down", onRetry })}
      />,
      { auth: authState("Admin") },
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Network down");
    await screen.getByRole("button", { name: "Retry loading" }).click();
    expect(onRetry).toHaveBeenCalledTimes(1);
    unmount();

    renderWithProviders(<MaintenanceBoard {...boardProps({ items: [], onAdd })} />, {
      auth: authState("Admin"),
    });
    expect(screen.getByText("No maintenance requests found")).toBeInTheDocument();
    await screen.getByRole("button", { name: "Add your first request" }).click();
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});
