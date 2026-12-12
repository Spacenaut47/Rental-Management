import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
};

const variants: Record<Variant, string> = {
  primary: "bg-brand text-white ring-1 ring-brand/10 hover:bg-brand-dark",
  secondary: "bg-surface text-ink-soft ring-1 ring-line hover:bg-surface-muted",
  danger: "bg-danger text-white hover:bg-danger-dark",
  ghost: "bg-transparent text-ink-soft shadow-none hover:bg-surface-muted",
};

export default function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium shadow-sm transition focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    />
  );
}
