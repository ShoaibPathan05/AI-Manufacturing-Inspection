import { AlertCircle, CloudUpload, FileImage, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui';

const ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const ACCEPTED_EXTENSION_RE = /\.(png|jpe?g|webp)$/i;

export interface StagedImageItem {
  id: string;
  file: File;
  previewUrl: string;
}

export function MultiImageDropzone({
  files,
  onFilesChange,
  maxSizeMb = 25,
  maxBatchCount = 50,
  disabled = false,
}: {
  files: File[];
  onFilesChange: (nextFiles: File[]) => void;
  maxSizeMb?: number;
  maxBatchCount?: number;
  disabled?: boolean;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const previews = useMemo<StagedImageItem[]>(() => {
    return files.map((file, idx) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${idx}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
  }, [files]);

  useEffect(() => {
    return () => {
      for (const item of previews) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [previews]);

  const addCandidateFiles = (fileList: FileList | File[] | null | undefined) => {
    if (!fileList || disabled) return;
    const candidates = Array.from(fileList);
    if (candidates.length === 0) return;

    const errors: string[] = [];
    const accepted: File[] = [];
    const maxBytes = maxSizeMb * 1024 * 1024;

    for (const candidate of candidates) {
      const extOk = ACCEPTED_EXTENSION_RE.test(candidate.name);
      const mimeOk = ACCEPTED_MIME_TYPES.includes(candidate.type) || extOk;

      if (!mimeOk) {
        errors.push(`${candidate.name}: Unsupported format. Use JPG, JPEG, PNG, or WEBP.`);
        continue;
      }
      if (candidate.size === 0) {
        errors.push(`${candidate.name}: File is empty.`);
        continue;
      }
      if (candidate.size > maxBytes) {
        errors.push(`${candidate.name}: Exceeds ${maxSizeMb} MB per-image limit.`);
        continue;
      }
      accepted.push(candidate);
    }

    const combined = [...files, ...accepted];
    if (combined.length > maxBatchCount) {
      errors.push(
        `Batch limit is ${maxBatchCount} images per run to keep browser memory stable; extra files were skipped.`,
      );
    }

    setValidationErrors(errors);
    if (accepted.length > 0) {
      onFilesChange(combined.slice(0, maxBatchCount));
    }
  };

  const removeAt = (indexToRemove: number) => {
    onFilesChange(files.filter((_, idx) => idx !== indexToRemove));
  };

  const clearAll = () => {
    setValidationErrors([]);
    onFilesChange([]);
  };

  const totalSizeMb = files.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024);

  return (
    <div className="space-y-3.5">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => {
          if (!disabled) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          addCandidateFiles(e.dataTransfer.files);
        }}
        aria-labelledby={inputId}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
          disabled
            ? 'cursor-not-allowed border-outline/20 bg-surface-container/40 opacity-60'
            : isDragging
              ? 'border-primary bg-secondary-container/40'
              : 'border-outline/30 bg-surface-container/55 hover:border-primary/60 hover:bg-surface-container'
        }`}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          disabled={disabled}
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            addCandidateFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary-container text-primary">
          <CloudUpload className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-3 text-sm font-semibold text-inverse-surface">
          Drop multiple product images here, or click to browse
        </p>
        <p className="mt-1 text-xs text-secondary">
          Supports JPG, JPEG, PNG, and WEBP up to {maxSizeMb} MB per image · Add multiple views or
          batches freely
        </p>
      </div>

      {validationErrors.length > 0 ? (
        <div
          role="alert"
          className="space-y-1 rounded-xl border border-error/25 bg-error-container/50 px-3.5 py-2.5 text-xs text-error"
        >
          {validationErrors.map((err) => (
            <p key={err} className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{err}</span>
            </p>
          ))}
        </div>
      ) : null}

      {files.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-outline-subtle bg-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center rounded-pill bg-secondary-container px-2.5 py-0.5 font-mono font-semibold text-primary">
                {files.length} {files.length === 1 ? 'Image' : 'Images'} Selected
              </span>
              <span className="font-mono text-[11px] text-secondary">
                Total: {totalSizeMb.toFixed(2)} MB
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add More</span>
              </Button>
              <Button variant="ghost" size="sm" disabled={disabled} onClick={clearAll}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear All</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {previews.map((item, idx) => (
              <div
                key={item.id}
                className="group relative overflow-hidden rounded-xl border border-outline-subtle bg-surface-card p-2"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface-container">
                  <img
                    src={item.previewUrl}
                    alt={`Preview ${idx + 1}: ${item.file.name}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-1.5 top-1.5 rounded bg-inverse-surface/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    #{idx + 1}
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeAt(idx)}
                    aria-label={`Remove ${item.file.name}`}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-surface-card/90 text-inverse-surface shadow-card transition-colors hover:bg-error hover:text-white disabled:opacity-40"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 min-w-0">
                  <p className="flex items-center gap-1 truncate text-[11px] font-semibold text-inverse-surface">
                    <FileImage className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate">{item.file.name}</span>
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-secondary">
                    {(item.file.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
