import { useId } from "react";

export type SortOption = { value: string; label: string };
export type SortValue = { sortBy: string; sortDir: "asc" | "desc" };

type SortFieldsProps = {
  options: readonly SortOption[];
  value: SortValue;
  onChange: (next: SortValue) => void;
};

export default function SortFields({ options, value, onChange }: SortFieldsProps) {
  const byId = useId();
  const dirId = useId();

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="field">
        <label htmlFor={byId} className="field-label">
          Sort by
        </label>
        <select
          id={byId}
          className="field-input"
          value={value.sortBy}
          onChange={(event) => onChange({ ...value, sortBy: event.target.value })}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={dirId} className="field-label">
          Direction
        </label>
        <select
          id={dirId}
          className="field-input"
          value={value.sortDir}
          onChange={(event) =>
            onChange({ ...value, sortDir: event.target.value as SortValue["sortDir"] })
          }
        >
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </select>
      </div>
    </div>
  );
}
