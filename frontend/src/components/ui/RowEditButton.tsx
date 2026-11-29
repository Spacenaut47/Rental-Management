import type { ReactNode } from "react";

type RowEditButtonProps = {
  label: string;
  onClick: () => void;
  children: ReactNode;
};

export default function RowEditButton({ label, onClick, children }: RowEditButtonProps) {
  return (
    <>
      <button type="button" aria-label={label} onClick={onClick} className="list-row-edit" />
      <div aria-hidden="true" className="list-row-content">
        {children}
      </div>
    </>
  );
}
