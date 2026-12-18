import { jsPDF } from 'jspdf';
import { computeReconciledTotals } from '@/lib/analytics/inspectionMetrics';
import { REFERENCE_VIEW_ANGLES } from '@/lib/inspection/referenceAngles';
import { DEFAULT_QUALITY_RULES } from '@/lib/workspace/workspaceStore';
import type { Defect, Inspection, ProductReferenceImage, QualityRules } from '@/types';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 14;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const HEADER_BOTTOM_Y = 26;
const FOOTER_TOP_Y = PAGE_H - 14;

const RGB = {
  primary: [0, 73, 38] as [number, number, number],
  primarySoft: [206, 230, 211] as [number, number, number],
  secondary: [78, 99, 84] as [number, number, number],
  ink: [25, 28, 26] as [number, number, number],
  muted: [94, 107, 98] as [number, number, number],
  border: [212, 221, 214] as [number, number, number],
  surface: [248, 250, 245] as [number, number, number],
  surfaceAlt: [236, 239, 233] as [number, number, number],
  error: [186, 26, 26] as [number, number, number],
  errorBg: [255, 218, 213] as [number, number, number],
  warning: [152, 69, 0] as [number, number, number],
  warningBg: [255, 235, 214] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

function decisionColors(decision: Inspection['decision']): {
  fg: [number, number, number];
  bg: [number, number, number];
  label: string;
} {
  if (decision === 'PASS') {
    return { fg: RGB.primary, bg: RGB.primarySoft, label: 'PASS' };
  }
  if (decision === 'FAIL') {
    return { fg: RGB.error, bg: RGB.errorBg, label: 'FAIL' };
  }
  if (decision === 'MANUAL_REVIEW') {
    return { fg: RGB.warning, bg: RGB.warningBg, label: 'MANUAL REVIEW' };
  }
  return { fg: RGB.muted, bg: RGB.surfaceAlt, label: 'UNDECIDED' };
}

function sanitizeText(val: string): string {
  return val.replace(/[^\x20-\x7E]/g, ' ').trim();
}

function drawInspectraHexLogo(doc: jsPDF, x: number, y: number, size: number) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size * 0.45;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  doc.setFillColor(...RGB.primary);
  doc.setDrawColor(...RGB.primary);
  doc.setLineWidth(0.5);
  doc.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) {
    doc.lineTo(pts[i][0], pts[i][1]);
  }
  doc.close();
  doc.fill();

  doc.setDrawColor(...RGB.white);
  doc.setLineWidth(0.7);
  doc.circle(cx, cy, r * 0.42, 'S');
  doc.line(cx - r * 0.16, cy, cx - r * 0.02, cy + r * 0.16);
  doc.line(cx - r * 0.02, cy + r * 0.16, cx + r * 0.24, cy - r * 0.16);
}

function drawPageHeader(
  doc: jsPDF,
  opts: { reportId: string; generatedAt: string; isDemo: boolean; reportSubtitle: string },
) {
  // Subtle top brand bar
  doc.setFillColor(...RGB.primary);
  doc.rect(0, 0, PAGE_W, 2.5, 'F');

  drawInspectraHexLogo(doc, MARGIN_X, 6.5, 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...RGB.primary);
  doc.text('INSPECTRA', MARGIN_X + 14, 11.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...RGB.secondary);
  doc.text(sanitizeText(opts.reportSubtitle), MARGIN_X + 14, 15.6);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...RGB.ink);
  doc.text(sanitizeText(`Report ID: ${opts.reportId}`), PAGE_W - MARGIN_X, 10.8, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...RGB.muted);
  const demoTag = opts.isDemo ? 'DEMO DATA  |  ' : '';
  doc.text(sanitizeText(`${demoTag}Generated: ${opts.generatedAt}`), PAGE_W - MARGIN_X, 15.2, {
    align: 'right',
  });

  doc.setDrawColor(...RGB.border);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, 20.5, PAGE_W - MARGIN_X, 20.5);
}

function applyFootersToAllPages(
  doc: jsPDF,
  opts: { reportId: string; generatedAt: string; isDemo: boolean },
) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...RGB.border);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, FOOTER_TOP_Y - 2, PAGE_W - MARGIN_X, FOOTER_TOP_Y - 2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...RGB.muted);
    const scopeLabel = opts.isDemo
      ? 'INSPECTRA QA  |  DEMO DATA SAMPLE REPORT'
      : 'INSPECTRA QA  |  Confidential Quality Inspection Record';
    doc.text(sanitizeText(`${scopeLabel}  |  ${opts.reportId}`), MARGIN_X, FOOTER_TOP_Y + 2.5);
    doc.text(`Page ${p} of ${totalPages}`, PAGE_W - MARGIN_X, FOOTER_TOP_Y + 2.5, {
      align: 'right',
    });
  }
}

async function loadImageAsJpegDataUrl(
  src: string | null | undefined,
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!src || typeof document === 'undefined' || typeof Image === 'undefined') return null;

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 1600);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const targetW = Math.min(900, img.naturalWidth || 640);
        const aspect = (img.naturalHeight || 480) / Math.max(1, img.naturalWidth || 640);
        const targetH = Math.max(1, Math.round(targetW * aspect));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.85), width: targetW, height: targetH });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawSectionHeading(doc: jsPDF, title: string, y: number): number {
  doc.setFillColor(...RGB.surfaceAlt);
  doc.rect(MARGIN_X, y, CONTENT_W, 7, 'F');
  doc.setFillColor(...RGB.primary);
  doc.rect(MARGIN_X, y, 2, 7, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...RGB.primary);
  doc.text(sanitizeText(title.toUpperCase()), MARGIN_X + 5, y + 4.8);
  return y + 10.5;
}

function drawKeyValueGrid(
  doc: jsPDF,
  rows: Array<{ label: string; value: string }>,
  startY: number,
  cols = 2,
): number {
  const colW = CONTENT_W / cols;
  const rowH = 12;
  let y = startY;

  rows.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = MARGIN_X + col * colW;
    const cellY = startY + row * rowH;

    doc.setDrawColor(...RGB.border);
    doc.setFillColor(...RGB.white);
    doc.rect(cellX, cellY, colW, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...RGB.muted);
    doc.text(sanitizeText(item.label.toUpperCase()), cellX + 3, cellY + 4.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...RGB.ink);
    const trimmed = sanitizeText(item.value).slice(0, cols === 2 ? 48 : 26);
    doc.text(trimmed || 'Not Available', cellX + 3, cellY + 9.2);

    y = cellY + rowH;
  });

  return y + 4;
}

async function renderIndividualProductPdf(
  doc: jsPDF,
  opts: {
    reportId: string;
    reportTitle: string;
    generatedAt: string;
    isDemo: boolean;
    inspection: Inspection;
    qualityRules: QualityRules;
    referenceImages: ProductReferenceImage[];
  },
) {
  const { reportId, reportTitle, generatedAt, isDemo, inspection, qualityRules, referenceImages } =
    opts;
  const headerOpts = {
    reportId,
    generatedAt,
    isDemo,
    reportSubtitle: 'Individual Unit Quality Inspection Report',
  };

  // =========================================================================
  // PAGE 1 — EXECUTIVE INSPECTION SUMMARY
  // =========================================================================
  drawPageHeader(doc, headerOpts);
  let y = HEADER_BOTTOM_Y;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...RGB.ink);
  doc.text(sanitizeText(reportTitle), MARGIN_X, y + 2);
  y += 8;

  const badge = decisionColors(inspection.decision);
  const inspectedAnglesCount = (inspection.angle_coverage ?? []).filter(
    (a) => a.status === 'inspected',
  ).length;
  const totalAngles = Math.max(6, (inspection.angle_coverage ?? []).length || 6);
  const confList = inspection.defects
    .map((d) => d.confidence ?? d.anomaly_score)
    .filter((v): v is number => typeof v === 'number');
  const peakConf = confList.length > 0 ? `${Math.round(Math.max(...confList) * 100)}%` : 'N/A';

  // Prominent Executive Decision & Score Banner
  doc.setDrawColor(...RGB.border);
  doc.setFillColor(...RGB.surface);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, 28, 2, 2, 'FD');

  doc.setFillColor(...badge.bg);
  doc.setDrawColor(...badge.fg);
  doc.roundedRect(MARGIN_X + 4, y + 4, 44, 20, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...badge.fg);
  doc.text(badge.label, MARGIN_X + 26, y + 12.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('FINAL DECISION', MARGIN_X + 26, y + 19, { align: 'center' });

  const kpis = [
    {
      label: 'QUALITY SCORE',
      value: inspection.quality_score !== null ? `${inspection.quality_score} / 100` : 'N/A',
    },
    { label: 'TOTAL DEFECTS', value: String(inspection.defects.length) },
    { label: 'PEAK CONFIDENCE', value: peakConf },
    { label: 'COVERAGE', value: `${inspectedAnglesCount} / ${totalAngles} Views` },
  ];
  kpis.forEach((k, i) => {
    const kx = MARGIN_X + 54 + i * 32;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...RGB.muted);
    doc.text(k.label, kx, y + 9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...RGB.ink);
    doc.text(k.value, kx, y + 18.5);
  });

  y += 34;
  y = drawSectionHeading(doc, 'Product & Traceability Metadata', y);
  y = drawKeyValueGrid(
    doc,
    [
      {
        label: 'Product Name',
        value: inspection.product_name ?? 'Unclassified Unit',
      },
      {
        label: 'Product Code / SKU',
        value: inspection.product_code ?? 'Unavailable',
      },
      {
        label: 'Serial / Unit ID',
        value: inspection.serial_number ?? inspection.inspection_id,
      },
      {
        label: 'Inspection ID',
        value: inspection.inspection_id,
      },
      {
        label: 'Batch ID',
        value: inspection.batch_code ?? 'No batch linked',
      },
      {
        label: 'Line & Camera',
        value: `${inspection.production_line_id ?? 'Station Default'} / ${
          inspection.camera_id ?? 'Optical Unit'
        }`,
      },
      {
        label: 'Capture Source',
        value: (inspection.source ?? 'upload').toUpperCase(),
      },
      {
        label: 'Inspection Timestamp',
        value: inspection.completed_at ?? inspection.created_at,
      },
    ],
    y,
    2,
  );

  y = drawSectionHeading(doc, 'Executive Quality Summary', y);
  const primaryDefect = inspection.defects[0]?.defect_type ?? 'None localized';
  const summaryLines = doc.splitTextToSize(
    sanitizeText(
      inspection.defects.length === 0
        ? `Unit ${inspection.serial_number ?? inspection.inspection_id} completed automated optical inspection with zero localized defects and achieved a quality score of ${
            inspection.quality_score ?? 'N/A'
          }/100 under rule version ${inspection.quality_rule_version ?? qualityRules.version}.`
        : `Unit ${inspection.serial_number ?? inspection.inspection_id} recorded ${
            inspection.defects.length
          } localized defect(s), led by "${primaryDefect}", resulting in an automated score of ${
            inspection.quality_score ?? 'N/A'
          }/100 and disposition ${badge.label}. Human verification status is "${
            inspection.review_state ?? 'pending'
          }".`,
    ),
    CONTENT_W - 8,
  ) as string[];

  doc.setDrawColor(...RGB.border);
  doc.setFillColor(...RGB.white);
  const boxH = Math.max(18, summaryLines.length * 4.8 + 7);
  doc.rect(MARGIN_X, y, CONTENT_W, boxH, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...RGB.ink);
  doc.text(summaryLines, MARGIN_X + 4, y + 6);

  // =========================================================================
  // PAGE 2 — PRODUCT IMAGE, DEFECT LOCALIZATION & REFERENCE VIEWS
  // =========================================================================
  doc.addPage();
  drawPageHeader(doc, headerOpts);
  y = HEADER_BOTTOM_Y;
  y = drawSectionHeading(doc, 'Inspected Unit Visual Evidence & Defect Localization', y);

  const imgBoxW = 112;
  const imgBoxH = 82;
  doc.setDrawColor(...RGB.border);
  doc.setFillColor(...RGB.surface);
  doc.rect(MARGIN_X, y, imgBoxW, imgBoxH, 'FD');

  const loadedProductImg = await loadImageAsJpegDataUrl(inspection.image_url);
  if (loadedProductImg) {
    doc.addImage(loadedProductImg.dataUrl, 'JPEG', MARGIN_X + 1, y + 1, imgBoxW - 2, imgBoxH - 2);
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...RGB.muted);
    doc.text('Captured product image unavailable in headless export', MARGIN_X + imgBoxW / 2, y + imgBoxH / 2, {
      align: 'center',
    });
  }

  // Draw numbered bounding box markers over the visual frame
  inspection.defects.forEach((def, idx) => {
    if (!def.bbox) return;
    const bx = MARGIN_X + 1 + def.bbox.x * (imgBoxW - 2);
    const by = y + 1 + def.bbox.y * (imgBoxH - 2);
    const bw = Math.max(4, def.bbox.width * (imgBoxW - 2));
    const bh = Math.max(4, def.bbox.height * (imgBoxH - 2));
    const color = def.source === 'anomaly_model' ? RGB.warning : RGB.error;

    doc.setDrawColor(...color);
    doc.setLineWidth(0.75);
    doc.rect(bx, by, bw, bh, 'S');

    doc.setFillColor(...color);
    doc.rect(bx, Math.max(y + 1, by - 4.2), 7.5, 4.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...RGB.white);
    doc.text(`#${idx + 1}`, bx + 1.2, Math.max(y + 3.9, by - 1.1));
  });

  // Right-hand Defect Legend
  const legendX = MARGIN_X + imgBoxW + 5;
  const legendW = CONTENT_W - imgBoxW - 5;
  doc.setDrawColor(...RGB.border);
  doc.setFillColor(...RGB.white);
  doc.rect(legendX, y, legendW, imgBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...RGB.primary);
  doc.text('DEFECT LEGEND', legendX + 3.5, y + 6);

  if (inspection.defects.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...RGB.muted);
    doc.text('No defects localized on this unit.', legendX + 3.5, y + 14);
  } else {
    let ly = y + 12.5;
    inspection.defects.slice(0, 7).forEach((d: Defect, idx: number) => {
      const conf =
        d.confidence !== null
          ? `${Math.round(d.confidence * 100)}%`
          : d.anomaly_score !== null
            ? `Score ${d.anomaly_score.toFixed(2)}`
            : 'N/A';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...RGB.ink);
      doc.text(sanitizeText(`#${idx + 1} ${d.defect_type}`), legendX + 3.5, ly);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...RGB.muted);
      doc.text(
        sanitizeText(`Severity: ${d.severity.toUpperCase()}  |  Conf: ${conf}`),
        legendX + 3.5,
        ly + 3.8,
      );
      ly += 9.5;
    });
  }

  y += imgBoxH + 8;
  y = drawSectionHeading(doc, 'Product Reference Baseline Views', y);

  if (referenceImages.length === 0) {
    doc.setDrawColor(...RGB.border);
    doc.setFillColor(...RGB.surface);
    doc.rect(MARGIN_X, y, CONTENT_W, 18, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...RGB.muted);
    doc.text(
      sanitizeText(
        `Matched reference angle: ${inspection.matched_reference_view ?? 'Front View'} (No additional reference thumbnails attached).`,
      ),
      MARGIN_X + 4,
      y + 10.5,
    );
  } else {
    const refSlice = referenceImages.slice(0, 3);
    const cardW = (CONTENT_W - 8) / 3;
    for (let i = 0; i < refSlice.length; i += 1) {
      const ref = refSlice[i];
      const cx = MARGIN_X + i * (cardW + 4);
      doc.setDrawColor(...RGB.border);
      doc.setFillColor(...RGB.white);
      doc.rect(cx, y, cardW, 48, 'FD');
      const loadedRef = await loadImageAsJpegDataUrl(ref.image_url);
      if (loadedRef) {
        doc.addImage(loadedRef.dataUrl, 'JPEG', cx + 2, y + 2, cardW - 4, 34);
      } else {
        doc.setFillColor(...RGB.surfaceAlt);
        doc.rect(cx + 2, y + 2, cardW - 4, 34, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...RGB.ink);
      doc.text(sanitizeText(ref.angle_label ?? 'Reference View'), cx + 3, y + 41.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...RGB.muted);
      doc.text(sanitizeText(`Type: ${ref.image_type}`), cx + 3, y + 45.8);
    }
  }

  // =========================================================================
  // PAGE 3 — TECHNICAL DEFECT ANALYSIS TABLE & MODEL NOTES
  // =========================================================================
  doc.addPage();
  drawPageHeader(doc, headerOpts);
  y = HEADER_BOTTOM_Y;
  y = drawSectionHeading(doc, 'Technical Defect Analysis Table', y);

  const defCols = [
    { header: 'ID', w: 14 },
    { header: 'Defect Category', w: 38 },
    { header: 'Location (ROI)', w: 30 },
    { header: 'Severity', w: 22 },
    { header: 'Confidence', w: 24 },
    { header: 'Measured Area', w: 32 },
    { header: 'Impact', w: 22 },
  ];

  // Table header
  let tx = MARGIN_X;
  doc.setFillColor(...RGB.primary);
  doc.rect(MARGIN_X, y, CONTENT_W, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...RGB.white);
  for (const col of defCols) {
    doc.text(col.header, tx + 2, y + 5.3);
    tx += col.w;
  }
  y += 8;

  if (inspection.defects.length === 0) {
    doc.setDrawColor(...RGB.border);
    doc.setFillColor(...RGB.white);
    doc.rect(MARGIN_X, y, CONTENT_W, 11, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...RGB.muted);
    doc.text('Zero localized defects recorded for this inspection unit.', MARGIN_X + 3, y + 7);
    y += 16;
  } else {
    inspection.defects.forEach((d, idx) => {
      const fill = idx % 2 === 0 ? RGB.white : RGB.surface;
      doc.setFillColor(...fill);
      doc.setDrawColor(...RGB.border);
      doc.rect(MARGIN_X, y, CONTENT_W, 9, 'FD');

      const loc = d.bbox
        ? `${Math.round(d.bbox.x * 100)}%, ${Math.round(d.bbox.y * 100)}%`
        : 'N/A';
      const conf =
        d.confidence !== null
          ? `${Math.round(d.confidence * 100)}%`
          : d.anomaly_score !== null
            ? `${d.anomaly_score.toFixed(2)} (anom)`
            : 'N/A';
      const area =
        d.affected_area_mm2 !== null && d.affected_area_mm2 !== undefined
          ? `${d.affected_area_mm2.toFixed(2)} mm2`
          : d.affected_area_px !== null
            ? `${d.affected_area_px} px (uncal.)`
            : 'Not Available';
      const impact =
        d.penalty_points !== null && d.penalty_points !== undefined
          ? `-${d.penalty_points} pts`
          : 'Not Available';

      const values = [
        `#${idx + 1}`,
        sanitizeText(d.defect_type).slice(0, 22),
        loc,
        d.severity.toUpperCase(),
        conf,
        area,
        impact,
      ];

      let cx = MARGIN_X;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...RGB.ink);
      values.forEach((v, cIdx) => {
        doc.text(v, cx + 2, y + 5.8);
        cx += defCols[cIdx].w;
      });
      y += 9;
    });
    y += 6;
  }

  y = drawSectionHeading(doc, 'Inference Model & Measurement Provenance', y);
  y = drawKeyValueGrid(
    doc,
    [
      { label: 'Model Engine', value: inspection.model_summary?.model_name ?? 'Unavailable' },
      { label: 'Model Version', value: inspection.model_summary?.model_version ?? 'N/A' },
      {
        label: 'Inference Status',
        value: inspection.model_summary?.inference_status ?? inspection.status,
      },
      {
        label: 'Physical Calibration',
        value: inspection.defects.some((d) => d.affected_area_mm2 !== null)
          ? 'Calibrated (mm2 available)'
          : 'Uncalibrated (Pixel area reported)',
      },
    ],
    y,
    2,
  );

  // =========================================================================
  // PAGE 4 — APPLIED QUALITY THRESHOLDS & MULTI-ANGLE COVERAGE
  // =========================================================================
  doc.addPage();
  drawPageHeader(doc, headerOpts);
  y = HEADER_BOTTOM_Y;
  y = drawSectionHeading(doc, 'Applied Quality Rules & Scoring Thresholds', y);

  y = drawKeyValueGrid(
    doc,
    [
      { label: 'Quality Rule Version', value: qualityRules.version },
      { label: 'PASS Minimum Score', value: `${qualityRules.pass_min_score} / 100` },
      { label: 'MANUAL REVIEW Band', value: `${qualityRules.manual_review_min_score} – ${Math.max(0, qualityRules.pass_min_score - 1)}` },
      {
        label: 'Critical Defect Auto-FAIL',
        value: qualityRules.critical_defect_forces_fail ? 'Enabled' : 'Disabled',
      },
      {
        label: 'Severity Penalty Weights',
        value: `L:${qualityRules.severity_penalties.low}  M:${qualityRules.severity_penalties.medium}  H:${qualityRules.severity_penalties.high}  C:${qualityRules.severity_penalties.critical}`,
      },
      {
        label: 'Confidence Gate',
        value: `${qualityRules.detection_confidence_threshold ?? 75}% (Min ${
          qualityRules.min_defect_size_px ?? 120
        } px)`,
      },
    ],
    y,
    2,
  );

  y = drawSectionHeading(doc, 'Multi-Angle Inspection Coverage Matrix', y);
  const coverageMap = new Map(
    (inspection.angle_coverage ?? []).map((entry) => [entry.angle.toLowerCase(), entry.status]),
  );
  const angles = REFERENCE_VIEW_ANGLES.slice(0, 6);
  angles.forEach((angle, idx) => {
    const status = coverageMap.get(angle.toLowerCase()) ?? 'not_inspected';
    const label =
      status === 'inspected' ? 'INSPECTED' : status === 'pending' ? 'PENDING' : 'NOT INSPECTED';
    doc.setFillColor(...(idx % 2 === 0 ? RGB.white : RGB.surface));
    doc.setDrawColor(...RGB.border);
    doc.rect(MARGIN_X, y, CONTENT_W, 8.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...RGB.ink);
    doc.text(angle, MARGIN_X + 3, y + 5.6);

    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...(status === 'inspected' ? RGB.primary : RGB.muted));
    doc.text(label, PAGE_W - MARGIN_X - 3, y + 5.6, { align: 'right' });
    y += 8.5;
  });

  y += 8;
  y = drawSectionHeading(doc, 'Operator & QA Human Review Disposition', y);
  drawKeyValueGrid(
    doc,
    [
      { label: 'Original AI Decision', value: badge.label },
      { label: 'Human Review State', value: (inspection.review_state ?? 'pending').toUpperCase() },
      { label: 'Inspector Notes', value: inspection.reviewer_notes ?? 'No manual notes logged' },
      { label: 'Signed By / Updated', value: inspection.reviewed_by ?? 'Unassigned' },
    ],
    y,
    2,
  );
}

function renderAggregatePdf(
  doc: jsPDF,
  opts: {
    reportId: string;
    reportTitle: string;
    dateRangeLabel: string;
    generatedAt: string;
    isDemo: boolean;
    inspections: Inspection[];
    qualityRules: QualityRules;
  },
) {
  const { reportId, reportTitle, dateRangeLabel, generatedAt, isDemo, inspections, qualityRules } =
    opts;
  const totals = computeReconciledTotals(inspections);
  const headerOpts = {
    reportId,
    generatedAt,
    isDemo,
    reportSubtitle: 'Quality Assurance Summary & Batch Audit Report',
  };

  // =========================================================================
  // PAGE 1 — EXECUTIVE AGGREGATE SUMMARY & DISTRIBUTIONS
  // =========================================================================
  drawPageHeader(doc, headerOpts);
  let y = HEADER_BOTTOM_Y;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...RGB.ink);
  doc.text(sanitizeText(reportTitle), MARGIN_X, y + 2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...RGB.secondary);
  doc.text(
    sanitizeText(`Date Scope: ${dateRangeLabel}  |  Inspected Units: ${inspections.length}`),
    MARGIN_X,
    y + 7.5,
  );
  y += 13;

  y = drawSectionHeading(doc, 'Executive Aggregate Metrics', y);
  y = drawKeyValueGrid(
    doc,
    [
      { label: 'Total Inspected Units', value: String(totals.totalInspections) },
      { label: 'Passed Units (PASS)', value: String(totals.passedCount) },
      { label: 'Rejected Units (FAIL)', value: String(totals.rejectedCount) },
      { label: 'Manual Review Units', value: String(totals.pendingReviewCount) },
      { label: 'Rejection Rate', value: `${totals.rejectionRate}%` },
      {
        label: 'Average Quality Score',
        value: totals.averageQualityScore !== null ? `${totals.averageQualityScore} / 100` : 'N/A',
      },
    ],
    y,
    3,
  );

  // Category & Severity Distribution
  const catMap = new Map<string, number>();
  const sevMap = new Map<string, number>();
  const dailyMap = new Map<string, { total: number; pass: number; fail: number; review: number; defects: number }>();

  for (const insp of inspections) {
    const day = (insp.completed_at ?? insp.created_at).slice(0, 10);
    const dBucket = dailyMap.get(day) ?? { total: 0, pass: 0, fail: 0, review: 0, defects: 0 };
    dBucket.total += 1;
    if (insp.decision === 'PASS') dBucket.pass += 1;
    else if (insp.decision === 'FAIL') dBucket.fail += 1;
    else if (insp.decision === 'MANUAL_REVIEW') dBucket.review += 1;
    dBucket.defects += insp.defects.length;
    dailyMap.set(day, dBucket);

    for (const d of insp.defects) {
      catMap.set(d.defect_type, (catMap.get(d.defect_type) ?? 0) + 1);
      sevMap.set(d.severity, (sevMap.get(d.severity) ?? 0) + 1);
    }
  }

  y = drawSectionHeading(doc, 'Defect Category & Severity Breakdown', y);
  const totalDefectCount = Array.from(catMap.values()).reduce((s, v) => s + v, 0);
  const catEntries = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 7);

  if (catEntries.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...RGB.muted);
    doc.text('No defects recorded in the selected scope.', MARGIN_X + 2, y + 4);
    y += 10;
  } else {
    catEntries.forEach(([name, count], idx) => {
      const pct = totalDefectCount > 0 ? ((count / totalDefectCount) * 100).toFixed(1) : '0.0';
      doc.setFillColor(...(idx % 2 === 0 ? RGB.white : RGB.surface));
      doc.setDrawColor(...RGB.border);
      doc.rect(MARGIN_X, y, CONTENT_W, 7.5, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...RGB.ink);
      doc.text(sanitizeText(name.toUpperCase()), MARGIN_X + 3, y + 5);
      doc.setFont('courier', 'bold');
      doc.text(`${count} (${pct}%)`, PAGE_W - MARGIN_X - 3, y + 5, { align: 'right' });
      y += 7.5;
    });
    y += 4;
  }

  const sevLine = `Severity Counts — Low: ${sevMap.get('low') ?? 0}   |   Medium: ${
    sevMap.get('medium') ?? 0
  }   |   High: ${sevMap.get('high') ?? 0}   |   Critical: ${sevMap.get('critical') ?? 0}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...RGB.secondary);
  doc.text(sanitizeText(sevLine), MARGIN_X, y + 2);
  y += 8;

  y = drawSectionHeading(doc, 'Daily Inspection Volume & Trend', y);
  const dayRows = Array.from(dailyMap.entries()).sort(([a], [b]) => a.localeCompare(b));
  const dCols = [
    { h: 'Date', w: 38 },
    { h: 'Inspected', w: 28 },
    { h: 'PASS', w: 28 },
    { h: 'FAIL', w: 28 },
    { h: 'REVIEW', w: 28 },
    { h: 'Defects', w: 32 },
  ];
  let dx = MARGIN_X;
  doc.setFillColor(...RGB.primary);
  doc.rect(MARGIN_X, y, CONTENT_W, 7.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...RGB.white);
  dCols.forEach((c) => {
    doc.text(c.h, dx + 2, y + 5.1);
    dx += c.w;
  });
  y += 7.5;

  dayRows.slice(0, 8).forEach(([day, counts], idx) => {
    doc.setFillColor(...(idx % 2 === 0 ? RGB.white : RGB.surface));
    doc.setDrawColor(...RGB.border);
    doc.rect(MARGIN_X, y, CONTENT_W, 7.5, 'FD');
    const rowVals = [
      day,
      String(counts.total),
      String(counts.pass),
      String(counts.fail),
      String(counts.review),
      String(counts.defects),
    ];
    let cx = MARGIN_X;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...RGB.ink);
    rowVals.forEach((v, i) => {
      doc.text(v, cx + 2, y + 5);
      cx += dCols[i].w;
    });
    y += 7.5;
  });

  // =========================================================================
  // PAGE 2+ — PRODUCT & UNIT INSPECTION LEDGER
  // =========================================================================
  doc.addPage();
  drawPageHeader(doc, headerOpts);
  y = HEADER_BOTTOM_Y;
  y = drawSectionHeading(doc, 'Product-Wise Inspection Summary Table', y);

  const unitCols = [
    { h: 'Unit / Serial', w: 32 },
    { h: 'Product', w: 50 },
    { h: 'Batch ID', w: 32 },
    { h: 'Score', w: 18 },
    { h: 'Decision', w: 22 },
    { h: 'Primary Defect', w: 28 },
  ];

  const drawUnitTableHeader = (currY: number) => {
    let tx = MARGIN_X;
    doc.setFillColor(...RGB.primary);
    doc.rect(MARGIN_X, currY, CONTENT_W, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...RGB.white);
    unitCols.forEach((c) => {
      doc.text(c.h, tx + 2, currY + 5.4);
      tx += c.w;
    });
    return currY + 8;
  };

  y = drawUnitTableHeader(y);

  inspections.forEach((item, idx) => {
    if (y + 9 > FOOTER_TOP_Y - 12) {
      doc.addPage();
      drawPageHeader(doc, headerOpts);
      y = drawUnitTableHeader(HEADER_BOTTOM_Y);
    }

    doc.setFillColor(...(idx % 2 === 0 ? RGB.white : RGB.surface));
    doc.setDrawColor(...RGB.border);
    doc.rect(MARGIN_X, y, CONTENT_W, 8.5, 'FD');

    const unitLabel = item.serial_number ?? item.product_code ?? item.inspection_id.slice(0, 10);
    const prodLabel = sanitizeText(item.product_name ?? item.product_code ?? 'Unclassified').slice(
      0,
      27,
    );
    const batchLabel = sanitizeText(item.batch_code ?? 'Unlinked').slice(0, 16);
    const scoreLabel = item.quality_score !== null ? `${item.quality_score}/100` : 'N/A';
    const decisionLabel = item.decision === 'MANUAL_REVIEW' ? 'REVIEW' : (item.decision ?? 'N/A');
    const primaryLabel = sanitizeText(item.defects[0]?.defect_type ?? 'None').slice(0, 16);

    const rowVals = [unitLabel, prodLabel, batchLabel, scoreLabel, decisionLabel, primaryLabel];
    let cx = MARGIN_X;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    rowVals.forEach((v, cIdx) => {
      if (cIdx === 4) {
        doc.setTextColor(...decisionColors(item.decision).fg);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setTextColor(...RGB.ink);
        doc.setFont('helvetica', 'normal');
      }
      doc.text(v, cx + 2, y + 5.6);
      cx += unitCols[cIdx].w;
    });
    y += 8.5;
  });

  if (y + 34 > FOOTER_TOP_Y - 6) {
    doc.addPage();
    drawPageHeader(doc, headerOpts);
    y = HEADER_BOTTOM_Y;
  } else {
    y += 8;
  }

  y = drawSectionHeading(doc, 'Active Quality Thresholds Applied', y);
  drawKeyValueGrid(
    doc,
    [
      { label: 'PASS Minimum Score', value: `${qualityRules.pass_min_score}/100` },
      { label: 'MANUAL REVIEW Min Score', value: `${qualityRules.manual_review_min_score}/100` },
      {
        label: 'Critical Defect Auto-FAIL',
        value: qualityRules.critical_defect_forces_fail ? 'Enabled' : 'Disabled',
      },
      { label: 'Rule Version', value: qualityRules.version },
    ],
    y,
    2,
  );
}

/**
 * Generates an enterprise multi-page A4 PDF quality report using jsPDF,
 * embedding INSPECTRA vector branding, product thumbnails, defect markers,
 * threshold policies, multi-angle coverage, and consistent footers.
 */
export async function buildInspectraReportPdfBlob(params: {
  reportId: string;
  reportTitle: string;
  dateRangeLabel: string;
  generatedAt: string;
  isDemo: boolean;
  inspections: Inspection[];
  qualityRules?: QualityRules;
  referenceImages?: ProductReferenceImage[];
}): Promise<Blob> {
  const {
    reportId,
    reportTitle,
    dateRangeLabel,
    generatedAt,
    isDemo,
    inspections,
    qualityRules = DEFAULT_QUALITY_RULES,
    referenceImages = [],
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  if (inspections.length === 1) {
    await renderIndividualProductPdf(doc, {
      reportId,
      reportTitle,
      generatedAt,
      isDemo,
      inspection: inspections[0],
      qualityRules,
      referenceImages,
    });
  } else {
    renderAggregatePdf(doc, {
      reportId,
      reportTitle,
      dateRangeLabel,
      generatedAt,
      isDemo,
      inspections,
      qualityRules,
    });
  }

  applyFootersToAllPages(doc, { reportId, generatedAt, isDemo });
  return doc.output('blob');
}

export function buildInspectraReportCsvBlob(inspections: Inspection[]): Blob {
  const header = [
    'Inspection ID',
    'Unit / Serial ID',
    'Product Name',
    'Product Code',
    'Decision',
    'Quality Score',
    'Defect Count',
    'Primary Defect',
    'Review State',
    'Timestamp',
  ].join(',');

  const rows = inspections.map((i) => {
    const cells = [
      i.inspection_id,
      i.serial_number ?? i.product_code ?? '',
      i.product_name ?? '',
      i.product_code ?? '',
      i.decision ?? '',
      i.quality_score ?? '',
      i.defects.length,
      i.defects[0]?.defect_type ?? 'None',
      i.review_state ?? 'pending',
      i.completed_at ?? i.created_at,
    ];
    return cells.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',');
  });

  return new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
}
