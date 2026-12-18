import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./sheet";

type FormSheetProps = {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
};

export default function FormSheet({
  open,
  title,
  description,
  onClose,
  children,
  wide = false,
}: FormSheetProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <SheetContent
        ref={contentRef}
        side="right"
        onOpenAutoFocus={() => {
          const active = document.activeElement;
          if (active instanceof HTMLElement && !contentRef.current?.contains(active)) {
            previousFocusRef.current = active;
          }
        }}
        onCloseAutoFocus={(event) => {
          const target = previousFocusRef.current;
          previousFocusRef.current = null;
          if (target?.isConnected) {
            event.preventDefault();
            target.focus();
          }
        }}
        className={cn(
          "flex h-full w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg",
          wide && "sm:max-w-2xl",
        )}
      >
        <SheetHeader className="border-b border-line px-5 py-4 pr-12">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">
            {description ?? `${title} form panel.`}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
