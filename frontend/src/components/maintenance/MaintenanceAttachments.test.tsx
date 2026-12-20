import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  let urlCounter = 0;

  beforeEach(() => {
    urlCounter = 0;
    Object.defineProperty(URL, "createObjectURL", {
      writable: true,
      value: vi.fn(() => `blob:preview-${++urlCounter}`),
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

  it("rejects oversized photos", async () => {
    const onUpload = vi.fn();
    render(<MaintenanceAttachments attachments={[]} loadPreview={vi.fn()} onUpload={onUpload} />);
    const oversized = pngFile("huge.png");
    Object.defineProperty(oversized, "size", { value: 5 * 1024 * 1024 + 1 });

    fireEvent.change(screen.getByLabelText("choose a file"), {
      target: { files: [oversized] },
    });

    expect(onUpload).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Each photo must be 5 MB or smaller.",
    );
  });

  it("shows the upload error or a fallback when upload fails", async () => {
    const onUpload = vi
      .fn()
      .mockRejectedValueOnce(new Error("Upload failed"))
      .mockRejectedValueOnce({});
    render(<MaintenanceAttachments attachments={[]} loadPreview={vi.fn()} onUpload={onUpload} />);
    const input = screen.getByLabelText("choose a file");

    fireEvent.change(input, { target: { files: [pngFile()] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Upload failed");

    fireEvent.change(input, { target: { files: [pngFile()] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("The photo could not be uploaded.");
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

  it("shows an error or fallback when a preview cannot be loaded", async () => {
    const user = userEvent.setup();
    const loadPreview = vi
      .fn()
      .mockResolvedValueOnce(new Blob(["x"], { type: "image/png" }))
      .mockRejectedValueOnce(new Error("Preview failed"))
      .mockRejectedValueOnce({});
    render(
      <MaintenanceAttachments
        attachments={[attachment]}
        loadPreview={loadPreview}
        onUpload={vi.fn()}
      />,
    );

    const view = await screen.findByRole("button", { name: "View photo leak.png" });
    await waitFor(() => expect(view).toBeEnabled());

    await user.click(view);
    expect(await screen.findByRole("alert")).toHaveTextContent("Preview failed");

    await user.click(view);
    expect(await screen.findByRole("alert")).toHaveTextContent("The photo could not be loaded.");
  });

  it("shows an unavailable placeholder when a thumbnail fails to load", async () => {
    render(
      <MaintenanceAttachments
        attachments={[attachment]}
        loadPreview={vi.fn().mockRejectedValue(new Error("Nope"))}
        onUpload={vi.fn()}
      />,
    );

    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View photo leak.png" })).toBeDisabled();
  });

  it("revokes preview object URLs when the lightbox closes and on unmount", async () => {
    const user = userEvent.setup();
    const loadPreview = vi.fn().mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    const { unmount } = render(
      <MaintenanceAttachments
        attachments={[attachment]}
        loadPreview={loadPreview}
        onUpload={vi.fn()}
      />,
    );

    const view = await screen.findByRole("button", { name: "View photo leak.png" });
    await waitFor(() => expect(view).toBeEnabled());
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);

    await user.click(view);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-2");

    await user.click(view);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(3);

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-3");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
  });

  it("ignores a pending preview response after unmount", async () => {
    const user = userEvent.setup();
    let resolvePreview!: (blob: Blob) => void;
    const loadPreview = vi
      .fn()
      .mockResolvedValueOnce(new Blob(["thumb"], { type: "image/png" }))
      .mockImplementationOnce(
        () =>
          new Promise<Blob>((resolve) => {
            resolvePreview = resolve;
          }),
      );
    const { unmount } = render(
      <MaintenanceAttachments
        attachments={[attachment]}
        loadPreview={loadPreview}
        onUpload={vi.fn()}
      />,
    );

    const view = await screen.findByRole("button", { name: "View photo leak.png" });
    await waitFor(() => expect(view).toBeEnabled());
    await user.click(view);
    unmount();

    await act(async () => {
      resolvePreview(new Blob(["full"], { type: "image/png" }));
      await Promise.resolve();
    });

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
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

  it("shows the delete error or a fallback when deletion fails", async () => {
    const user = userEvent.setup();
    const onDelete = vi
      .fn()
      .mockRejectedValueOnce(new Error("Delete failed"))
      .mockRejectedValueOnce({});
    render(
      <MaintenanceAttachments
        attachments={[attachment]}
        loadPreview={vi.fn().mockResolvedValue(new Blob(["x"]))}
        onUpload={vi.fn()}
        onDelete={onDelete}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete photo leak.png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Delete failed");

    await user.click(screen.getByRole("button", { name: "Delete photo leak.png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The photo could not be deleted.");
  });

  it("enforces the five photo limit and disables the dropzone", async () => {
    const onUpload = vi.fn();
    const five = Array.from({ length: 5 }, (_, index) => ({
      ...attachment,
      id: index + 1,
      fileName: `photo-${index + 1}.png`,
    }));
    render(
      <MaintenanceAttachments
        attachments={five}
        loadPreview={vi.fn().mockResolvedValue(new Blob(["x"]))}
        onUpload={onUpload}
      />,
    );

    expect(screen.getByText("Photo limit reached (5 of 5).")).toBeInTheDocument();
    expect(screen.queryByText("choose a file")).not.toBeInTheDocument();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeDisabled();

    const dropzone = input.parentElement!;
    fireEvent.dragOver(dropzone, { dataTransfer: { files: [pngFile()] } });
    fireEvent.drop(dropzone, { dataTransfer: { files: [pngFile()] } });
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("shows focus styling for the file input and upload progress", () => {
    render(
      <MaintenanceAttachments
        attachments={[]}
        loadPreview={vi.fn()}
        onUpload={vi.fn()}
        uploading
      />,
    );

    const input = screen.getByLabelText("choose a file") as HTMLInputElement;
    expect(input).toBeDisabled();
    expect(input.parentElement?.className).toContain("has-[input:focus-visible]:ring-2");
    expect(screen.getByRole("status")).toHaveTextContent("Uploading…");
  });

  it("hides the uploader when uploads are not allowed and shows loading and error states", () => {
    const { rerender } = render(
      <MaintenanceAttachments
        attachments={[]}
        loadPreview={vi.fn()}
        onUpload={vi.fn()}
        canUpload={false}
        isLoading
      />,
    );

    expect(screen.queryByLabelText("choose a file")).not.toBeInTheDocument();
    expect(screen.getByText("Loading photos…")).toBeInTheDocument();

    rerender(
      <MaintenanceAttachments
        attachments={[]}
        loadPreview={vi.fn()}
        onUpload={vi.fn()}
        canUpload={false}
        isError
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Photos could not be loaded.");
  });
});
