import { useCallback } from "react";
import useAuthHttp from "./useAuthHttp";
import { queryString } from "../types/paging";

export type ExportEntity =
  "properties" | "tenants" | "units" | "leases" | "payments" | "maintenance" | "audit";

export type ExportParams = Record<string, string | number | boolean | undefined | null>;

export default function useDownloadCsv() {
  const http = useAuthHttp();

  return useCallback(
    async (entity: ExportEntity, params: ExportParams, fallbackName = entity) => {
      const response = await http<string>({
        url: `/exports/${entity}${queryString(params ?? {})}`,
        method: "GET",
        responseType: "text",
      }).catch((error: unknown) => {
        const status = (error as { response?: { status?: number } }).response?.status;
        throw new Error(
          status
            ? `Failed to export ${entity} CSV (${status}).`
            : `Failed to export ${entity} CSV.`,
        );
      });

      const disposition = String(response.headers["content-disposition"] ?? "");
      const fileName = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `${fallbackName}.csv`;
      const url = URL.createObjectURL(new Blob([response.data], { type: "text/csv" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      setTimeout(() => {
        link.remove();
        URL.revokeObjectURL(url);
      }, 0);
    },
    [http],
  );
}
