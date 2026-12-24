import { describe, expect, it, vi } from "vitest";
import { openDocumentPdf } from "./pdf";

describe("openDocumentPdf", () => {
  it("opens a blob URL in a new tab for preview", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const http = vi.fn().mockResolvedValue({ data: new Blob(["pdf"]) });

    await openDocumentPdf(http, 42, "preview");

    expect(http).toHaveBeenCalledWith({ url: "/documents/42/pdf", responseType: "blob" });
    expect(openSpy).toHaveBeenCalledWith("blob:preview", "_blank", "noopener,noreferrer");
  });

  it("triggers a download link for download mode", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:dl");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const http = vi.fn().mockResolvedValue({ data: new Blob(["pdf"]) });

    await openDocumentPdf(http, 42, "download");

    expect(http).toHaveBeenCalledWith({ url: "/documents/42/pdf", responseType: "blob" });
    expect(clickSpy).toHaveBeenCalled();
  });
});
