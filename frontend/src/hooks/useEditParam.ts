import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

function parseId(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return value > 0 ? value : null;
}

export function useEditParam() {
  const [searchParams, setSearchParams] = useSearchParams();
  const editId = parseId(searchParams.get("edit"));

  const clearEditParam = useCallback(() => {
    if (!searchParams.has("edit")) return;
    setSearchParams(
      (current) => {
        if (!current.has("edit")) return current;
        const next = new URLSearchParams(current);
        next.delete("edit");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  return { editId, clearEditParam };
}
