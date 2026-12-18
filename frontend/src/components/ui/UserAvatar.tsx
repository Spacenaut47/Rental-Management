import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { createAvatarDataUri, getAvatarPalette, getInitials, type AvatarStyle } from "@/lib/avatar";
import { useAvatarStyle } from "@/hooks/useAvatarStyle";
import { Avatar, AvatarFallback, AvatarImage } from "./avatar";

export type UserAvatarSize = "sm" | "md" | "lg";

export type UserAvatarProps = {
  name: string;
  seed?: string;
  size?: UserAvatarSize;
  style?: AvatarStyle;
  className?: string;
};

const sizeClasses: Record<UserAvatarSize, string> = {
  sm: "h-6 w-6 text-[0.625rem]",
  md: "h-9 w-9 text-xs",
  lg: "h-12 w-12 text-sm",
};

export default function UserAvatar({ name, seed, size = "md", style, className }: UserAvatarProps) {
  const { avatarStyle } = useAvatarStyle();
  const activeStyle = style ?? avatarStyle;
  const resolvedSeed = seed?.trim() ? seed : name;
  const palette = useMemo(() => getAvatarPalette(resolvedSeed), [resolvedSeed]);
  const imageSrc = useMemo(
    () => (activeStyle === "initials" ? null : createAvatarDataUri(resolvedSeed, activeStyle)),
    [activeStyle, resolvedSeed],
  );
  const initials = useMemo(() => getInitials(name), [name]);

  return (
    <Avatar
      aria-hidden="true"
      className={cn("ring-1 ring-black/5 dark:ring-white/10", sizeClasses[size], className)}
    >
      {imageSrc ? <AvatarImage src={imageSrc} alt="" aria-hidden="true" draggable={false} /> : null}
      <AvatarFallback
        className="font-semibold tracking-tight text-white"
        style={{
          backgroundImage: `linear-gradient(135deg, ${palette.from}, ${palette.to})`,
        }}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
