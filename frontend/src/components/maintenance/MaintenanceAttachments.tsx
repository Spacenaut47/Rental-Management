import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import Button from "../ui/Button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { getErrorMessage } from "../../lib/errors";

export type MaintenanceAttachmentItem = {
  id: number;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy?: string | null;
  createdAtUtc: string;
};

const MAX_ATTACHMENTS = 5;
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

type MaintenanceAttachmentsProps = {
  attachments: MaintenanceAttachmentItem[];
  loadPreview: (attachmentId: number) => Promise<Blob>;
  onUpload: (file: File) => Promise<unknown> | unknown;
  onDelete?: (attachmentId: number) => Promise<unknown> | unknown;
  isLoading?: boolean;
  isError?: boolean;
  uploading?: boolean;
  canUpload?: boolean;
  heading?: string;
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentThumb({
  attachment,
  loadPreview,
  onOpen,
  onDelete,
}: {
  attachment: MaintenanceAttachmentItem;
  loadPreview: (attachmentId: number) => Promise<Blob>;
  onOpen: (attachment: MaintenanceAttachmentItem) => void;
  onDelete?: (attachmentId: number) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    loadPreview(attachment.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id, loadPreview]);

  return (
    <li className="relative overflow-hidden rounded-lg border border-line bg-surface-muted">
      <button
        type="button"
        className="block w-full focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        onClick={() => onOpen(attachment)}
        aria-label={`View photo ${attachment.fileName}`}
        disabled={!url}
      >
        {url ? (
          <img src={url} alt="" className="h-28 w-full object-cover" />
        ) : (
          <span className="flex h-28 items-center justify-center text-xs text-muted">
            {failed ? "Unavailable" : "Loading…"}
          </span>
        )}
      </button>
      <p className="truncate px-2 pt-1 text-xs font-medium text-ink" title={attachment.fileName}>
        {attachment.fileName}
      </p>
      <p className="px-2 pb-1 text-[10px] text-muted">{formatSize(attachment.sizeBytes)}</p>
      {onDelete ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="absolute top-1 right-1 h-7 w-7 bg-surface/80 p-0 text-danger hover:bg-danger-soft"
          aria-label={`Delete photo ${attachment.fileName}`}
          onClick={() => onDelete(attachment.id)}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      ) : null}
    </li>
  );
}

/**
 * Drag-and-drop photo uploader with a thumbnail grid and an accessible
 * lightbox. Reused by the staff maintenance sheet and the tenant portal.
 */
export default function MaintenanceAttachments({
  attachments,
  loadPreview,
  onUpload,
  onDelete,
  isLoading = false,
  isError = false,
  uploading = false,
  canUpload = true,
  heading = "Photos",
}: MaintenanceAttachmentsProps) {
  const inputId = useId();
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewRequestRef = useRef(0);
  const mountedRef = useRef(true);
  const atCapacity = attachments.length >= MAX_ATTACHMENTS;
  const uploadDisabled = uploading || atCapacity;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      previewRequestRef.current += 1;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setLocalError(null);

    if (atCapacity) {
      setLocalError(`You can attach at most ${MAX_ATTACHMENTS} photos.`);
      return;
    }
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setLocalError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setLocalError("Each photo must be 5 MB or smaller.");
      return;
    }

    try {
      await onUpload(file);
    } catch (error) {
      setLocalError(getErrorMessage(error, "The photo could not be uploaded."));
    }
  };

  const handleDelete = async (attachmentId: number) => {
    if (!onDelete) return;
    setLocalError(null);
    try {
      await onDelete(attachmentId);
    } catch (error) {
      setLocalError(getErrorMessage(error, "The photo could not be deleted."));
    }
  };

  const openPreview = async (attachment: MaintenanceAttachmentItem) => {
    setLocalError(null);
    const requestId = ++previewRequestRef.current;
    try {
      const blob = await loadPreview(attachment.id);
      if (!mountedRef.current || requestId !== previewRequestRef.current) return;
      const url = URL.createObjectURL(blob);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = url;
      setPreview({ url, name: attachment.fileName });
    } catch (error) {
      if (!mountedRef.current || requestId !== previewRequestRef.current) return;
      setLocalError(getErrorMessage(error, "The photo could not be loaded."));
    }
  };

  const closePreview = () => {
    previewRequestRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreview(null);
  };

  return (
    <section aria-label={heading} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{heading}</h3>
        <span className="text-xs text-muted">
          {attachments.length} / {MAX_ATTACHMENTS}
        </span>
      </div>

      {canUpload ? (
        <div
          onDragOver={(event) => {
            if (uploadDisabled) return;
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            if (uploadDisabled) return;
            void handleFiles(event.dataTransfer.files);
          }}
          className={`rounded-lg border border-dashed p-4 text-center text-sm transition has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-brand/40 has-[input:focus-visible]:outline-none ${
            dragActive ? "border-brand bg-brand-soft" : "border-line bg-surface-muted/50"
          } ${uploadDisabled ? "opacity-60" : ""}`}
        >
          <ImagePlus className="mx-auto mb-1 h-5 w-5 text-muted" aria-hidden="true" />
          <p className="text-muted">
            {atCapacity ? (
              `Photo limit reached (${MAX_ATTACHMENTS} of ${MAX_ATTACHMENTS}).`
            ) : (
              <>
                Drag a photo here or{" "}
                <label
                  htmlFor={inputId}
                  className="cursor-pointer font-medium text-brand-dark underline-offset-2 hover:underline"
                >
                  choose a file
                </label>
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-muted">JPEG, PNG, or WebP · up to 5 MB each</p>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={uploadDisabled}
            onChange={(event) => {
              void handleFiles(event.target.files);
              event.target.value = "";
            }}
          />
          {uploading ? (
            <p role="status" className="mt-2 text-xs text-muted">
              Uploading…
            </p>
          ) : null}
        </div>
      ) : null}

      {localError ? (
        <p role="alert" className="text-sm text-danger-dark">
          {localError}
        </p>
      ) : null}
      {isError ? (
        <p role="alert" className="text-sm text-danger-dark">
          Photos could not be loaded.
        </p>
      ) : null}

      {isLoading ? <p className="text-sm text-muted">Loading photos…</p> : null}

      {!isLoading && attachments.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {attachments.map((attachment) => (
            <AttachmentThumb
              key={attachment.id}
              attachment={attachment}
              loadPreview={loadPreview}
              onOpen={(item) => void openPreview(item)}
              onDelete={onDelete ? (id) => void handleDelete(id) : undefined}
            />
          ))}
        </ul>
      ) : null}

      {!isLoading && !isError && attachments.length === 0 ? (
        <p className="text-sm text-muted">No photos attached yet.</p>
      ) : null}

      <Dialog
        open={preview !== null}
        onOpenChange={(open) => {
          if (!open) closePreview();
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogTitle>{preview?.name ?? "Photo"}</DialogTitle>
          <DialogDescription className="sr-only">
            Full-size photo attached to the maintenance request.
          </DialogDescription>
          {preview ? (
            <img
              src={preview.url}
              alt={preview.name}
              className="max-h-[70vh] w-full object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
