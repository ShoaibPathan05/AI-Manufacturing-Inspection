import { Eye, EyeOff, Flame, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useState } from 'react';
import type { Defect } from '@/types';

const SEVERITY_BOX_STYLES: Record<
  Defect['severity'],
  { border: string; badgeBg: string; fill: string }
> = {
  low: {
    border: 'border-primary',
    badgeBg: 'bg-primary text-white',
    fill: 'bg-primary/10',
  },
  medium: {
    border: 'border-warning',
    badgeBg: 'bg-warning text-white',
    fill: 'bg-warning/10',
  },
  high: {
    border: 'border-tertiary',
    badgeBg: 'bg-tertiary text-white',
    fill: 'bg-tertiary/10',
  },
  critical: {
    border: 'border-error',
    badgeBg: 'bg-error text-white',
    fill: 'bg-error/15',
  },
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;

export function DefectOverlay({
  imageUrl,
  heatmapUrl,
  alt,
  defects,
  selectedDefectId,
  onSelectDefect,
  showToggle = true,
  enableZoom = false,
  aspectClassName = 'aspect-[16/10]',
}: {
  imageUrl: string | null | undefined;
  heatmapUrl?: string | null;
  alt: string;
  defects: Defect[];
  selectedDefectId?: string | null;
  onSelectDefect?: (defectId: string) => void;
  showToggle?: boolean;
  enableZoom?: boolean;
  aspectClassName?: string;
}) {
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [imgDimensions, setImgDimensions] = useState<{ width: number; height: number } | null>(
    null,
  );

  if (!imageUrl) {
    return (
      <div
        className={`flex ${aspectClassName} items-center justify-center rounded-xl border border-outline-subtle bg-surface-container text-xs text-secondary`}
      >
        Image preview not available
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {showToggle || enableZoom || heatmapUrl ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-secondary">
            {defects.length} {defects.length === 1 ? 'defect' : 'defects'} localized
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {enableZoom ? (
              <div className="inline-flex items-center gap-1 rounded-pill border border-outline/25 bg-surface-card px-2 py-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
                  disabled={zoom <= MIN_ZOOM}
                  className="rounded p-1 text-inverse-surface hover:bg-surface-container disabled:opacity-40"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[3rem] text-center font-mono text-[11px] font-semibold text-inverse-surface">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
                  disabled={zoom >= MAX_ZOOM}
                  className="rounded p-1 text-inverse-surface hover:bg-surface-container disabled:opacity-40"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                {zoom > 1 ? (
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="rounded p-1 text-secondary hover:bg-surface-container hover:text-inverse-surface"
                    aria-label="Reset zoom"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            ) : null}

            {heatmapUrl ? (
              <button
                type="button"
                onClick={() => setShowHeatmap((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 font-medium transition-colors ${
                  showHeatmap
                    ? 'border-warning bg-warning-container text-warning'
                    : 'border-outline/25 bg-surface-card text-inverse-surface hover:bg-surface-container'
                }`}
              >
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{showHeatmap ? 'Hide Heatmap' : 'Anomaly Heatmap'}</span>
              </button>
            ) : null}

            {showToggle ? (
              <button
                type="button"
                onClick={() => setShowAnnotations((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-pill border border-outline/25 bg-surface-card px-3 py-1 font-medium text-inverse-surface transition-colors hover:bg-surface-container"
              >
                {showAnnotations ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Original Image</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Show Annotations</span>
                  </>
                )}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div
        className={`relative flex ${aspectClassName} w-full items-center justify-center overflow-auto rounded-xl border border-outline-subtle bg-[#E7E5DE]`}
      >
        {/* Inner wrapper tracks exact rendered image bounds so normalized 0..1 bboxes scale cleanly at any zoom */}
        <div
          className="relative max-h-full max-w-full origin-center transition-transform duration-150"
          style={{
            ...(imgDimensions
              ? { aspectRatio: `${imgDimensions.width} / ${imgDimensions.height}` }
              : {}),
            transform: `scale(${zoom})`,
          }}
        >
          <img
            src={imageUrl}
            alt={alt}
            onLoad={(e) => {
              const target = e.currentTarget;
              if (target.naturalWidth && target.naturalHeight) {
                setImgDimensions({
                  width: target.naturalWidth,
                  height: target.naturalHeight,
                });
              }
            }}
            className="block max-h-full max-w-full object-contain"
          />

          {showHeatmap && heatmapUrl ? (
            <img
              src={heatmapUrl}
              alt={`${alt} anomaly heatmap overlay`}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-55 mix-blend-multiply"
            />
          ) : null}

          {showAnnotations
            ? defects.map((defect, index) => {
                if (!defect.bbox) return null;
                const style = SEVERITY_BOX_STYLES[defect.severity];
                const isSelected = selectedDefectId === defect.defect_id;
                const leftPct = Math.max(0, Math.min(1, defect.bbox.x)) * 100;
                const topPct = Math.max(0, Math.min(1, defect.bbox.y)) * 100;
                const widthPct = Math.max(0.02, Math.min(1 - defect.bbox.x, defect.bbox.width)) * 100;
                const heightPct =
                  Math.max(0.02, Math.min(1 - defect.bbox.y, defect.bbox.height)) * 100;

                const labelText =
                  defect.source === 'anomaly_model'
                    ? `${index + 1}. Unknown anomaly`
                    : `${index + 1}. ${defect.defect_type}`;

                const borderStyleClass =
                  defect.source === 'anomaly_model' ? 'border-dashed' : 'border-solid';

                return (
                  <button
                    key={defect.defect_id}
                    type="button"
                    onClick={onSelectDefect ? () => onSelectDefect(defect.defect_id) : undefined}
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                    }}
                    className={`absolute border-2 ${borderStyleClass} transition-all ${style.border} ${style.fill} ${
                      isSelected ? 'ring-2 ring-white ring-offset-1' : ''
                    }`}
                    aria-label={`${labelText}, source ${defect.source}, severity ${defect.severity}`}
                  >
                    <span
                      className={`absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] font-bold shadow-card ${style.badgeBg}`}
                    >
                      {labelText}
                    </span>
                  </button>
                );
              })
            : null}
        </div>
      </div>

      {defects.length > 0 ? (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border-2 border-solid border-error bg-error/15" />
            <span>Known Defect (YOLO / Solid)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border-2 border-dashed border-warning bg-warning/15" />
            <span>Unknown Anomaly (PatchCore / Dashed)</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
