import { useEffect, useRef } from "react";

export function useDeepLinkEditor<T>(
  editId: number | null,
  item: T | undefined,
  open: (item: T) => void,
  prepare?: (item: T) => void,
) {
  const openedId = useRef<number | null>(null);

  useEffect(() => {
    if (editId === null) {
      openedId.current = null;
      return;
    }
    if (!item || openedId.current === editId) return;
    openedId.current = editId;
    prepare?.(item);
    open(item);
  }, [editId, item, open, prepare]);
}
