import { useCallback } from "react";
import { useAppSelector } from "../app/hooks";
import { API_BASE } from "../lib/constants";
import { queryString } from "../types/paging";

export type ExportEntity =
  "properties" | "tenants" | "units" | "leases" | "payments" | "maintenance" | "audit";

export type ExportParams = Record<string, string | number | boolean | undefined | null>;

export default function useDownloadCsv() {
  const token = useAppSelector((state) => state.auth.token);

  return useCallback(
    async (entity: ExportEntity, params: ExportParams, fallbackName = entity) => {
      const response = await fetch(`${API_BASE}/exports/${entity}${queryString(params ?? {})}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!response.ok) throw new Error(`Failed to export ${entity} CSV (${response.status}).`);

      const disposition = response.headers.get("Content-Disposition") ?? "";
      const fileName = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `${fallbackName}.csv`;
      const url = URL.createObjectURL(new Blob([await response.text()], { type: "text/csv" }));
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
    [token],
  );
}
