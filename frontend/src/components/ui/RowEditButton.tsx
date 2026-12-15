import { useId, type ReactNode } from "react";

type RowEditButtonProps = {
  label: string;
  onClick: () => void;
  children: ReactNode;
};

export default function RowEditButton({ label, onClick, children }: RowEditButtonProps) {
  const contentId = useId();

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-describedby={contentId}
        onClick={onClick}
        className="list-row-edit"
      />
      <div id={contentId} className="list-row-content">
        {children}
      </div>
    </>
  );
}
