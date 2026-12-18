import { useCallback, useEffect, useState } from "react";
import {
  applyTheme,
  getSystemTheme,
  loadTheme,
  setThemePreference,
  THEME_CHANGE_EVENT,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

export function useTheme() {
  const [theme, setThemeState] = useState<ThemePreference>(() => loadTheme());
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  const resolvedTheme: ResolvedTheme = theme === "system" ? systemTheme : theme;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const handleCustomChange = (event: Event) => {
      const next = (event as CustomEvent<ThemePreference>).detail;
      if (next) {
        setThemeState(next);
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, handleCustomChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, handleCustomChange);
  }, []);

  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      setSystemTheme(applyTheme("system"));
    };
    media.addEventListener("change", handleMediaChange);
    return () => media.removeEventListener("change", handleMediaChange);
  }, [theme]);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    setThemePreference(next);
  }, []);

  return { theme, resolvedTheme, setTheme };
}
