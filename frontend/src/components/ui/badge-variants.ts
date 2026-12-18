import { cva, type VariantProps } from "class-variance-authority";

export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-border bg-surface-muted text-ink-soft",
        outline: "border-border bg-transparent text-foreground",
        success: "border-success-line bg-success-soft text-success-dark",
        warning: "border-warning-line bg-warning-soft text-warning-dark",
        destructive: "border-danger-line bg-danger-soft text-danger-dark",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export type BadgeVariantProps = VariantProps<typeof badgeVariants>;
