import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MaintenanceAttachments from "./MaintenanceAttachments";

const attachment = {
  id: 3,
  fileName: "leak.png",
  contentType: "image/png",
  sizeBytes: 2048,
  uploadedBy: "admin",
  createdAtUtc: "2026-03-01T00:00:00Z",
};

const pngFile = (name = "photo.png") =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type: "image/png" });

describe("MaintenanceAttachments", () => {
  beforeEach(() => {
    Object.defineProperty(URL, "createObjectURL", {
      writable: true,
      value: vi.fn(() => "blob:preview"),
    });
    Object.defineProperty(URL, "revokeObjectURL", { writable: true, value: vi.fn() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uploads an accepted image", async () => {
    const user = userEvent.setup();
    const onUpload = vi.fn().mockResolvedValue(undefined);
    render(<MaintenanceAttachments attachments={[]} loadPreview={vi.fn()} onUpload={onUpload} />);

    await user.upload(screen.getByLabelText("choose a file"), pngFile());

    expect(onUpload).toHaveBeenCalledTimes(1);
    expect(screen.getByText("No photos attached yet.")).toBeInTheDocument();
  });

  it("rejects an unsupported file type", async () => {
    const onUpload = vi.fn();
    render(<MaintenanceAttachments attachments={[]} loadPreview={vi.fn()} onUpload={onUpload} />);

    fireEvent.change(screen.getByLabelText("choose a file"), {
      target: { files: [new File(["hello"], "notes.txt", { type: "text/plain" })] },
    });

    expect(onUpload).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Choose a JPEG, PNG, or WebP image.",
    );
  });

  it("shows thumbnails and opens the lightbox", async () => {
    const user = userEvent.setup();
    const loadPreview = vi.fn().mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    render(
      <MaintenanceAttachments
        attachments={[attachment]}
        loadPreview={loadPreview}
        onUpload={vi.fn()}
      />,
    );

    const view = await screen.findByRole("button", { name: "View photo leak.png" });
    await user.click(view);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("leak.png");
    expect(screen.getByRole("img", { name: "leak.png" })).toBeInTheDocument();
  });

  it("deletes an attachment", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(
      <MaintenanceAttachments
        attachments={[attachment]}
        loadPreview={vi.fn().mockResolvedValue(new Blob(["x"]))}
        onUpload={vi.fn()}
        onDelete={onDelete}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete photo leak.png" }));

    expect(onDelete).toHaveBeenCalledWith(3);
  });
});
