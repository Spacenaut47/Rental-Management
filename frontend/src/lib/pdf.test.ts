import { describe, expect, it, vi } from "vitest";
import { openDocumentPdf } from "./pdf";

describe("openDocumentPdf", () => {
  it("opens a blank tab synchronously and navigates it to the blob URL on preview", async () => {
    const fakeTab = { opener: window as unknown, location: { href: "" }, close: vi.fn() };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(fakeTab as unknown as Window);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const http = vi.fn().mockResolvedValue({ data: new Blob(["pdf"]) });

    await openDocumentPdf(http, 42, "preview");

    expect(openSpy).toHaveBeenCalledWith("", "_blank");
    expect(fakeTab.opener).toBeNull();
    expect(fakeTab.location.href).toBe("blob:preview");
  });

  it("throws when preview popup is blocked", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const http = vi.fn();

    await expect(openDocumentPdf(http, 42, "preview")).rejects.toThrow("Popup blocked");
    expect(http).not.toHaveBeenCalled();
  });

  it("closes the preview tab and rethrows when PDF fetch fails", async () => {
    const fakeTab = { opener: window as unknown, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(fakeTab as unknown as Window);
    const http = vi.fn().mockRejectedValue(new Error("Network error"));

    await expect(openDocumentPdf(http, 42, "preview")).rejects.toThrow("Network error");
    expect(fakeTab.close).toHaveBeenCalled();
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
