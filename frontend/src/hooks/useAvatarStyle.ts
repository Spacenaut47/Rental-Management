import { useCallback, useEffect, useState } from "react";
import {
  AVATAR_STYLE_CHANGE_EVENT,
  AVATAR_STYLE_STORAGE_KEY,
  isAvatarStyle,
  loadAvatarStyle,
  setAvatarStylePreference,
  type AvatarStyle,
} from "@/lib/avatar";

export function useAvatarStyle() {
  const [avatarStyle, setAvatarStyleState] = useState<AvatarStyle>(() => loadAvatarStyle());

  useEffect(() => {
    const handleChange = (event: Event) => {
      const next = (event as CustomEvent<AvatarStyle>).detail;
      if (isAvatarStyle(next)) setAvatarStyleState(next);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== AVATAR_STYLE_STORAGE_KEY) return;
      setAvatarStyleState(loadAvatarStyle());
    };
    window.addEventListener(AVATAR_STYLE_CHANGE_EVENT, handleChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(AVATAR_STYLE_CHANGE_EVENT, handleChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setAvatarStyle = useCallback((next: AvatarStyle) => {
    setAvatarStyleState(next);
    setAvatarStylePreference(next);
  }, []);

  return { avatarStyle, setAvatarStyle };
}
