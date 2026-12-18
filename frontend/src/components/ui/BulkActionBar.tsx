import Button from "./Button";

type BulkActionBarProps = {
  selectedCount: number;
  allSelected: boolean;
  onToggleAll: () => void;
  onClear: () => void;
  onDelete?: () => void;
  onMarkInProgress?: () => void;
  onMarkResolved?: () => void;
};

export default function BulkActionBar({
  selectedCount,
  allSelected,
  onToggleAll,
  onClear,
  onDelete,
  onMarkInProgress,
  onMarkResolved,
}: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div
      role="toolbar"
      aria-label="Bulk actions"
      className="sticky top-14 z-30 mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-brand/20 bg-brand-soft px-4 py-2 text-sm shadow-xs"
    >
      <label className="flex items-center gap-2 font-medium text-brand-dark">
        <input
          type="checkbox"
          aria-label="Select all"
          checked={allSelected}
          onChange={onToggleAll}
          className="h-4 w-4"
        />
        Select all
      </label>
      <span className="text-xs text-muted">{selectedCount} selected</span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {onMarkInProgress && (
          <Button
            type="button"
            variant="secondary"
            aria-label="Mark selected in progress"
            onClick={onMarkInProgress}
          >
            Mark selected in progress
          </Button>
        )}
        {onMarkResolved && (
          <Button
            type="button"
            variant="secondary"
            aria-label="Mark selected resolved"
            onClick={onMarkResolved}
          >
            Mark selected resolved
          </Button>
        )}
        {onDelete && (
          <Button type="button" variant="danger" aria-label="Delete selected" onClick={onDelete}>
            Delete selected
          </Button>
        )}
        <Button type="button" variant="secondary" aria-label="Clear selection" onClick={onClear}>
          Clear selection
        </Button>
      </div>
    </div>
  );
}
