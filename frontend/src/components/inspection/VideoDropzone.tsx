import { AlertCircle, Film, UploadCloud } from 'lucide-react';
import { useRef, useState } from 'react';
import conveyorDemoVideoUrl from '@/assets/videos/conveyor-background.mp4';
import { Button } from '@/components/ui';

const ACCEPTED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-msvideo',
  'video/avi',
  'video/msvideo',
]);
const ACCEPTED_EXTENSIONS = /\.(mp4|avi|mov|webm)$/i;
const MAX_VIDEO_BYTES = 500 * 1024 * 1024; // Max conveyor upload size (backend enforces 250 MB)

export function VideoDropzone({
  disabled = false,
  onSelectVideo,
  showDemoSample = true,
}: {
  disabled?: boolean;
  onSelectVideo: (file: File) => void;
  showDemoSample?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const validateAndEmit = (fileList: FileList | null) => {
    setValidationError(null);
    if (!fileList || fileList.length === 0) return;

    const file = fileList[0];
    const hasValidType = ACCEPTED_VIDEO_TYPES.has(file.type) || ACCEPTED_EXTENSIONS.test(file.name);
    if (!hasValidType) {
      setValidationError(
        `Unsupported file format "${file.name}". Please upload an MP4, AVI, MOV, or WebM conveyor video.`,
      );
      return;
    }
    if (file.size === 0) {
      setValidationError(`Selected video file "${file.name}" is empty (0 bytes).`);
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setValidationError(
        `Video file "${file.name}" exceeds the 500 MB browser processing limit.`,
      );
      return;
    }
    onSelectVideo(file);
  };

  const handleLoadSampleVideo = async () => {
    setValidationError(null);
    setLoadingSample(true);
    try {
      const res = await fetch(conveyorDemoVideoUrl);
      if (!res.ok) throw new Error('Unable to load bundled sample conveyor video.');
      const blob = await res.blob();
      const sampleFile = new File([blob], 'sample-conveyor-inspection.mp4', {
        type: 'video/mp4',
      });
      onSelectVideo(sampleFile);
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Unable to load sample conveyor video.',
      );
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="space-y-3">
      <div
        role="region"
        aria-label="Conveyor video upload area"
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled) validateAndEmit(e.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-primary bg-secondary-container/40'
            : 'border-outline/30 bg-surface hover:border-primary/45'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/x-msvideo,video/avi,video/quicktime,video/webm,.mp4,.avi,.mov,.webm"
          className="sr-only"
          aria-label="Upload conveyor video file"
          disabled={disabled}
          onChange={(e) => {
            validateAndEmit(e.target.files);
            e.target.value = '';
          }}
        />

        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary-container text-primary">
          <UploadCloud className="h-6 w-6" aria-hidden="true" />
        </span>

        <h3 className="mt-3 font-display text-sm font-bold text-inverse-surface">
          Drop conveyor belt video here
        </h3>
        <p className="mt-1 text-xs text-secondary">
          Supports MP4, AVI, MOV, and WebM formats. Multiple products are automatically detected,
          tracked without duplicate counting, and evaluated with YOLO + PatchCore on the backend
          (or browser fallback offline).
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Select Conveyor Video</span>
          </Button>

          {showDemoSample ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled || loadingSample}
              onClick={() => void handleLoadSampleVideo()}
            >
              <span>{loadingSample ? 'Loading Sample...' : 'Use Bundled Conveyor Video'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {validationError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-error/25 bg-error-container/60 px-3.5 py-2.5 text-xs text-error"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      ) : null}
    </div>
  );
}
