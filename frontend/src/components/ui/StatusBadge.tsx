import { CheckCircle2, AlertTriangle, XCircle, Clock } from 'lucide-react';
import type { Decision, Severity } from '@/types';

const DECISION_CONFIG: Record<
  Decision,
  { label: string; classes: string; Icon: typeof CheckCircle2 }
> = {
  PASS: {
    label: 'PASS',
    classes: 'bg-secondary-container text-primary border-primary/20',
    Icon: CheckCircle2,
  },
  FAIL: {
    label: 'FAIL',
    classes: 'bg-error-container text-error border-error/25',
    Icon: XCircle,
  },
  MANUAL_REVIEW: {
    label: 'MANUAL REVIEW',
    classes: 'bg-warning-container text-warning border-warning/25',
    Icon: AlertTriangle,
  },
};

export function DecisionBadge({ decision }: { decision: Decision | null | undefined }) {
  if (!decision) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-outline/25 bg-surface-container px-2.5 py-0.5 text-xs font-semibold text-secondary">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Pending</span>
      </span>
    );
  }

  const cfg = DECISION_CONFIG[decision];
  const Icon = cfg.Icon;

  return (
    <span
      aria-label={`Inspection decision: ${cfg.label}`}
      className={`inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

const SEVERITY_CONFIG: Record<Severity, { label: string; classes: string; dot: string }> = {
  low: {
    label: 'Low',
    classes: 'bg-secondary-container/70 text-primary border-primary/15',
    dot: 'bg-primary',
  },
  medium: {
    label: 'Medium',
    classes: 'bg-warning-container text-warning border-warning/20',
    dot: 'bg-warning',
  },
  high: {
    label: 'High',
    classes: 'bg-tertiary-container/15 text-tertiary border-tertiary/25',
    dot: 'bg-tertiary',
  },
  critical: {
    label: 'Critical',
    classes: 'bg-error-container text-error border-error/25',
    dot: 'bg-error',
  },
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const cfg = SEVERITY_CONFIG[severity];
  return (
    <span
      aria-label={`Severity: ${cfg.label}`}
      className={`inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-xs font-medium ${cfg.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
