import { AlertCircle, CloudUpload, FileImage, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui';

const DEFAULT_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/tiff'];

export function FileDropzone({
  file,
  onFileSelect,
  maxSizeMb = 25,
  title = 'Drop product reference images here, or click to browse',
  helperText,
}: {
  file: File | null;
  onFileSelect: (file: File | null) => void;
  maxSizeMb?: number;
  title?: string;
  helperText?: string;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const validateAndAccept = (candidate: File | undefined) => {
    if (!candidate) return;
    setValidationError(null);

    const extOk = /\.(png|jpe?g|webp|tiff?)$/i.test(candidate.name);
    const mimeOk = DEFAULT_ACCEPTED_TYPES.includes(candidate.type) || extOk;
    if (!mimeOk) {
      setValidationError('Unsupported file format. Upload PNG, JPG, WEBP, or TIFF images.');
      return;
    }

    const maxBytes = maxSizeMb * 1024 * 1024;
    if (candidate.size > maxBytes) {
      setValidationError(`File exceeds maximum size limit of ${maxSizeMb} MB.`);
      return;
    }

    onFileSelect(candidate);
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          validateAndAccept(e.dataTransfer.files?.[0]);
        }}
        aria-labelledby={inputId}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
          isDragging
            ? 'border-primary bg-secondary-container/40'
            : 'border-outline/30 bg-surface-container/55 hover:border-primary/60 hover:bg-surface-container'
        }`}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.tif,.tiff,image/png,image/jpeg,image/webp,image/tiff"
          className="sr-only"
          onChange={(e) => {
            validateAndAccept(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary-container text-primary">
          <CloudUpload className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-3 text-sm font-semibold text-inverse-surface">{title}</p>
        <p className="mt-1 text-xs text-secondary">
          {helperText ?? `Supports PNG, JPG, WEBP, TIFF up to ${maxSizeMb} MB · Recommended 1080×1080px+`}
        </p>
      </div>

      {validationError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-error/25 bg-error-container/50 px-3 py-2 text-xs text-error"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      ) : null}

      {file && previewUrl ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-outline-subtle bg-surface-card p-3">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={previewUrl}
              alt={`Selected preview for ${file.name}`}
              className="h-14 w-14 shrink-0 rounded-lg border border-outline-subtle bg-surface-container object-contain"
            />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-inverse-surface">
                <FileImage className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{file.name}</span>
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-secondary">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onFileSelect(null)}
            aria-label="Remove selected image"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
