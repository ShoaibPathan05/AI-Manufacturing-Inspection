"""Audit-ready ReportLab PDF builder for single inspection and filtered summary reports."""

from __future__ import annotations

import io
from collections import Counter
from datetime import datetime, timezone
from typing import Any

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    Image as RLImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.models.enums import Decision
from app.models.inspection import Inspection
from app.models.report import Report
from app.models.video_inspection import TrackedProduct, VideoInspection


def _fmt_dt(dt: datetime | None) -> str:
    if dt is None:
        return "N/A"
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")


def _styled_table(data: list[list[Any]], col_widths: list[float] | None = None) -> Table:
    table = Table(data, colWidths=col_widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return table


def _make_pdf_thumbnail(image_bytes: bytes | None) -> RLImage | None:
    if not image_bytes:
        return None
    try:
        with PILImage.open(io.BytesIO(image_bytes)) as img:
            rgb = img.convert("RGB")
            w, h = rgb.size
            if w <= 0 or h <= 0:
                return None
            max_w, max_h = 4.5 * inch, 2.8 * inch
            scale = min(max_w / w, max_h / h, 1.0)
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=85)
            buf.seek(0)
            return RLImage(buf, width=w * scale, height=h * scale)
    except Exception:
        return None


def build_inspection_report_pdf(
    *,
    report: Report,
    inspection: Inspection,
    image_bytes: bytes | None = None,
) -> bytes:
    """Render an audit-ready PDF document for a single Inspection record."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title=f"Inspection Report {inspection.id}",
    )
    styles = getSampleStyleSheet()
    heading_style = ParagraphStyle(
        "SectionHeading", parent=styles["Heading2"], spaceBefore=10, spaceAfter=6
    )

    story: list[Any] = [
        Paragraph("Manufacturing Quality Inspection Report", styles["Title"]),
        Spacer(1, 0.1 * inch),
        Paragraph(
            f"<b>Report ID:</b> {report.id}<br/>"
            f"<b>Generated At:</b> {_fmt_dt(datetime.now(timezone.utc))}<br/>"
            f"<b>Inspection ID:</b> {inspection.id}",
            styles["Normal"],
        ),
        Spacer(1, 0.15 * inch),
    ]

    story.append(Paragraph("Product & Inspection Summary", heading_style))
    product_name = inspection.product.name if inspection.product else "Unknown"
    product_code = inspection.product.product_code if inspection.product else "N/A"
    batch_code = inspection.batch.batch_code if inspection.batch else "N/A"
    verdict = inspection.decision.value if inspection.decision else "PENDING"
    score_str = f"{inspection.quality_score:.2f} / 100" if inspection.quality_score is not None else "N/A"

    summary_rows = [
        ["Field", "Value", "Field", "Value"],
        ["Product Code", product_code, "Product Name", product_name],
        ["Batch Code", batch_code, "Source", inspection.source.value],
        ["Status", inspection.status.value, "Verdict", verdict],
        ["Quality Score", score_str, "Rule Version", inspection.quality_rule_version or "N/A"],
        ["Serial Number", inspection.serial_number or "N/A", "Review State", inspection.review_state.value],
        ["Created At", _fmt_dt(inspection.created_at), "Completed At", _fmt_dt(inspection.completed_at)],
    ]
    story.append(_styled_table(summary_rows, col_widths=[1.2 * inch, 2.3 * inch, 1.2 * inch, 2.4 * inch]))
    story.append(Spacer(1, 0.15 * inch))

    thumbnail = _make_pdf_thumbnail(image_bytes)
    if thumbnail is not None:
        story.append(Paragraph("Captured Product Evidence", heading_style))
        story.append(thumbnail)
        story.append(Spacer(1, 0.15 * inch))

    story.append(Paragraph("Detected Defects & Measurements", heading_style))
    if inspection.defects:
        defect_rows: list[list[Any]] = [
            ["Type", "Source", "Severity", "Confidence", "Anomaly", "Area (px)", "Area Ratio", "Area (mm2)"]
        ]
        for d in inspection.defects:
            defect_rows.append(
                [
                    d.defect_type,
                    d.source.value,
                    d.severity.value,
                    f"{d.confidence:.3f}" if d.confidence is not None else "N/A",
                    f"{d.anomaly_score:.3f}" if d.anomaly_score is not None else "N/A",
                    f"{d.affected_area_px:.1f}" if d.affected_area_px is not None else "N/A",
                    f"{d.affected_area_ratio:.4f}" if d.affected_area_ratio is not None else "N/A",
                    f"{d.affected_area_mm2:.2f}" if d.affected_area_mm2 is not None else "N/A (no cal.)",
                ]
            )
        story.append(
            _styled_table(
                defect_rows,
                col_widths=[
                    1.05 * inch,
                    0.95 * inch,
                    0.7 * inch,
                    0.75 * inch,
                    0.7 * inch,
                    0.75 * inch,
                    0.75 * inch,
                    1.15 * inch,
                ],
            )
        )
    else:
        story.append(Paragraph("No defects recorded for this inspection.", styles["Normal"]))
    story.append(Spacer(1, 0.15 * inch))

    story.append(Paragraph("Human Review Audit Trail", heading_style))
    if inspection.reviews:
        rev_rows: list[list[Any]] = [
            ["Timestamp", "Action", "Corrected Type", "Corrected Severity", "Reason"]
        ]
        for r in sorted(inspection.reviews, key=lambda x: x.created_at):
            rev_rows.append(
                [
                    _fmt_dt(r.created_at),
                    r.action.value,
                    r.corrected_defect_type or "—",
                    r.corrected_severity.value if r.corrected_severity else "—",
                    r.reason or "—",
                ]
            )
        story.append(_styled_table(rev_rows, col_widths=[1.6 * inch, 1.3 * inch, 1.1 * inch, 1.0 * inch, 2.1 * inch]))
    else:
        story.append(Paragraph("No human reviews recorded yet.", styles["Normal"]))

    doc.build(story)
    return buffer.getvalue()


def build_summary_report_pdf(
    *,
    report: Report,
    inspections: list[Inspection],
) -> bytes:
    """Render an aggregated filtered summary PDF report."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title=f"Summary Quality Report {report.id}",
    )
    styles = getSampleStyleSheet()
    heading_style = ParagraphStyle(
        "SectionHeading", parent=styles["Heading2"], spaceBefore=10, spaceAfter=6
    )

    total = len(inspections)
    pass_cnt = sum(1 for i in inspections if i.decision == Decision.PASS)
    fail_cnt = sum(1 for i in inspections if i.decision == Decision.FAIL)
    mr_cnt = sum(1 for i in inspections if i.decision == Decision.MANUAL_REVIEW)
    scores = [float(i.quality_score) for i in inspections if i.quality_score is not None]
    avg_score = f"{(sum(scores) / len(scores)):.2f}" if scores else "N/A"
    pass_rate = f"{(pass_cnt / total * 100.0):.2f}%" if total > 0 else "0.00%"

    story: list[Any] = [
        Paragraph("Manufacturing Quality Summary Report", styles["Title"]),
        Spacer(1, 0.1 * inch),
        Paragraph(
            f"<b>Report ID:</b> {report.id}<br/>"
            f"<b>Generated At:</b> {_fmt_dt(datetime.now(timezone.utc))}<br/>"
            f"<b>Filters Applied:</b> {report.filters}",
            styles["Normal"],
        ),
        Spacer(1, 0.15 * inch),
        Paragraph("Aggregated Quality Metrics", heading_style),
        _styled_table(
            [
                ["Total Inspections", "PASS", "FAIL", "MANUAL_REVIEW", "Pass Rate", "Avg Quality Score"],
                [str(total), str(pass_cnt), str(fail_cnt), str(mr_cnt), pass_rate, avg_score],
            ],
            col_widths=[1.2 * inch, 0.9 * inch, 0.9 * inch, 1.3 * inch, 1.2 * inch, 1.6 * inch],
        ),
        Spacer(1, 0.15 * inch),
        Paragraph("Defect Breakdown", heading_style),
    ]

    defect_counter: Counter[str] = Counter()
    for insp in inspections:
        for d in insp.defects:
            defect_counter[d.defect_type] += 1
    if defect_counter:
        cat_rows = [["Defect Type", "Count"]] + [[k, str(v)] for k, v in defect_counter.most_common()]
        story.append(_styled_table(cat_rows, col_widths=[4.0 * inch, 3.1 * inch]))
    else:
        story.append(Paragraph("No defects recorded in the matching inspection scope.", styles["Normal"]))
    story.append(Spacer(1, 0.15 * inch))

    story.append(Paragraph("Recent Matching Inspections", heading_style))
    if inspections:
        insp_rows: list[list[Any]] = [
            ["Inspection ID", "Product", "Decision", "Score", "Defects", "Created At"]
        ]
        for insp in inspections[:50]:
            insp_rows.append(
                [
                    str(insp.id)[:8] + "...",
                    insp.product.product_code if insp.product else str(insp.product_id)[:8],
                    insp.decision.value if insp.decision else insp.status.value,
                    f"{insp.quality_score:.1f}" if insp.quality_score is not None else "N/A",
                    str(len(insp.defects)),
                    _fmt_dt(insp.created_at),
                ]
            )
        story.append(
            _styled_table(
                insp_rows,
                col_widths=[1.1 * inch, 1.3 * inch, 1.2 * inch, 0.8 * inch, 0.8 * inch, 1.9 * inch],
            )
        )
    else:
        story.append(Paragraph("No inspections match the selected filters.", styles["Normal"]))

    doc.build(story)
    return buffer.getvalue()


def build_video_report_pdf(
    *,
    report: Report,
    video: VideoInspection,
    products: list[TrackedProduct],
    thumbnails: dict[str, bytes] | None = None,
) -> bytes:
    """Render an audit-ready ReportLab PDF for a completed conveyor-belt video inspection."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title=f"Video Inspection Report {video.id}",
    )
    styles = getSampleStyleSheet()
    heading_style = ParagraphStyle(
        "SectionHeading", parent=styles["Heading2"], spaceBefore=10, spaceAfter=6
    )
    thumbs = thumbnails or {}

    story: list[Any] = [
        Paragraph("Conveyor-Belt Video Quality Inspection Report", styles["Title"]),
        Spacer(1, 0.1 * inch),
        Paragraph(
            f"<b>Report ID:</b> {report.id}<br/>"
            f"<b>Video Inspection ID:</b> {video.id}<br/>"
            f"<b>Generated At:</b> {_fmt_dt(datetime.now(timezone.utc))}",
            styles["Normal"],
        ),
        Spacer(1, 0.12 * inch),
        Paragraph("1. Video Information", heading_style),
        _styled_table(
            [
                ["Field", "Value"],
                ["Uploaded Filename", video.original_filename],
                ["Product Family", video.product_family],
                ["Resolution", f"{video.width or 0}x{video.height or 0}"],
                ["Frame Rate (FPS)", f"{video.fps or 0:.2f}"],
                ["Duration (s)", f"{video.duration_seconds or 0:.2f}"],
                ["Frames Sampled / Inspected", f"{video.sampled_frames} / {video.frames_inspected}"],
                ["Processing Status", video.status.value],
            ],
            col_widths=[2.3 * inch, 4.8 * inch],
        ),
        Spacer(1, 0.12 * inch),
        Paragraph("2. Product & Defect Statistics", heading_style),
        _styled_table(
            [
                ["Total Products", "PASS", "FAIL", "MANUAL_REVIEW", "Tracking Warnings"],
                [
                    str(video.total_products_detected),
                    str(video.passed_count),
                    str(video.failed_count),
                    str(video.manual_review_count),
                    str(video.tracking_failures_count),
                ],
            ],
            col_widths=[1.4 * inch, 1.1 * inch, 1.1 * inch, 1.6 * inch, 1.9 * inch],
        ),
        Spacer(1, 0.12 * inch),
        Paragraph("3. Individual Product Inspection Results", heading_style),
    ]

    if products:
        prod_rows: list[list[Any]] = [
            ["Product ID", "Timestamp (s)", "Quality", "Anomaly", "Decision", "Explanation"]
        ]
        for tp in products[:50]:
            prod_rows.append(
                [
                    tp.tracking_label,
                    f"{tp.best_timestamp_sec:.2f}",
                    f"{tp.quality_score:.1f}" if tp.quality_score is not None else "N/A",
                    f"{tp.anomaly_score:.3f}" if tp.anomaly_score is not None else "N/A",
                    tp.decision.value,
                    Paragraph((tp.explanation or "")[:180], styles["Normal"]),
                ]
            )
        story.append(
            _styled_table(
                prod_rows,
                col_widths=[1.05 * inch, 0.85 * inch, 0.7 * inch, 0.7 * inch, 1.05 * inch, 2.75 * inch],
            )
        )

        # Include representative product / evidence thumbnails when available
        gallery_added = False
        for tp in products[:6]:
            crop_img = _make_pdf_thumbnail(thumbs.get(tp.crop_storage_key or ""))
            ev_key = tp.heatmap_storage_key or tp.annotated_storage_key or ""
            ev_img = _make_pdf_thumbnail(thumbs.get(ev_key))
            if crop_img or ev_img:
                if not gallery_added:
                    story.append(Spacer(1, 0.12 * inch))
                    story.append(Paragraph("4. Product & Defect Visual Evidence", heading_style))
                    gallery_added = True
                story.append(Paragraph(f"<b>{tp.tracking_label}</b> ({tp.decision.value})", styles["Normal"]))
                row_imgs = [c for c in (crop_img, ev_img) if c is not None]
                story.append(Table([row_imgs]))
                story.append(Spacer(1, 0.08 * inch))
    else:
        story.append(Paragraph("No products were detected in the uploaded video.", styles["Normal"]))

    doc.build(story)
    return buffer.getvalue()
