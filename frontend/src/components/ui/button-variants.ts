import { cva, type VariantProps } from "class-variance-authority";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-sm hover:bg-brand-dark",
        primary:
          "bg-brand text-white shadow-sm ring-1 ring-brand/10 hover:-translate-y-px hover:bg-brand-dark active:translate-y-0 active:scale-[0.98]",
        secondary:
          "bg-surface text-ink-soft shadow-sm ring-1 ring-line hover:-translate-y-px hover:bg-surface-muted active:translate-y-0 active:scale-[0.98]",
        danger:
          "bg-danger text-white shadow-sm hover:-translate-y-px hover:bg-danger-dark active:translate-y-0 active:scale-[0.98]",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-danger-dark",
        outline:
          "border border-border bg-background text-foreground shadow-xs hover:bg-surface-muted",
        ghost: "bg-transparent text-ink-soft shadow-none hover:bg-surface-muted",
        link: "text-brand underline-offset-4 hover:underline",
      },
      size: {
        default: "px-3.5 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-lg px-5",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;
