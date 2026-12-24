import type { AxiosRequestConfig, AxiosResponse } from "axios";

type HttpClient = <T = unknown>(config: AxiosRequestConfig) => Promise<AxiosResponse<T>>;

export async function openDocumentPdf(
  http: HttpClient,
  id: number,
  mode: "download" | "preview",
): Promise<void> {
  if (mode === "preview") {
    // Open the tab synchronously during the user gesture so delayed responses
    // are not blocked by popup blockers; drop opener before navigating.
    const previewTab = window.open("", "_blank");
    if (!previewTab) {
      throw new Error("Popup blocked. Please allow pop-ups to preview the PDF.");
    }
    previewTab.opener = null;
    try {
      const response = await http<Blob>({ url: `/documents/${id}/pdf`, responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      previewTab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      previewTab.close();
      throw error;
    }
    return;
  }

  const response = await http<Blob>({ url: `/documents/${id}/pdf`, responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = `lease-agreement-${id}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
