import { useCallback } from "react";
import {
  useLazyExportCsvQuery,
  type ExportEntity,
  type ExportParams,
} from "../services/endpoints/exportsApi";

export default function useDownloadCsv() {
  const [trigger] = useLazyExportCsvQuery();

  return useCallback(
    async (entity: ExportEntity, params: ExportParams, fileName = entity) => {
      const csv = await trigger({ entity, params }).unwrap();
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${fileName}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    },
    [trigger],
  );
}
