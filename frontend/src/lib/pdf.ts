import type { AxiosRequestConfig, AxiosResponse } from "axios";

type HttpClient = <T = unknown>(config: AxiosRequestConfig) => Promise<AxiosResponse<T>>;

export async function openDocumentPdf(
  http: HttpClient,
  id: number,
  mode: "download" | "preview",
): Promise<void> {
  const response = await http<Blob>({ url: `/documents/${id}/pdf`, responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  if (mode === "preview") {
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const link = document.createElement("a");
  link.href = url;
  link.download = `lease-agreement-${id}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
