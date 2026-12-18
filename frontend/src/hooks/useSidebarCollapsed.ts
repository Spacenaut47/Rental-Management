import { useCallback, useEffect, useState } from "react";

const SIDEBAR_KEY = "rm_sidebar_collapsed";
const SIDEBAR_CHANGE_EVENT = "rm:sidebar-change";

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "true";
  } catch {
    return false;
  }
}

export function useSidebarCollapsed() {
  const [collapsed, setCollapsedState] = useState<boolean>(() => loadCollapsed());

  useEffect(() => {
    const onChange = (event: Event) => {
      const next = (event as CustomEvent<boolean>).detail;
      if (typeof next === "boolean") setCollapsedState(next);
    };
    window.addEventListener(SIDEBAR_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(SIDEBAR_CHANGE_EVENT, onChange);
  }, []);

  const setCollapsed = useCallback((next: boolean) => {
    setCollapsedState(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, String(next));
    } catch {
      // Ignore storage errors in restricted environments.
    }
    window.dispatchEvent(new CustomEvent<boolean>(SIDEBAR_CHANGE_EVENT, { detail: next }));
  }, []);

  const toggle = useCallback(() => {
    setCollapsed(!collapsed);
  }, [collapsed, setCollapsed]);

  return { collapsed, setCollapsed, toggle };
}
