import type { ReactNode } from 'react';
import { Card } from './Card';

export interface StatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'default' | 'primary' | 'warning' | 'error';
  icon?: ReactNode;
}

const VALUE_TONE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'text-inverse-surface',
  primary: 'text-primary',
  warning: 'text-warning',
  error: 'text-error',
};

export function StatCard({
  label,
  value,
  subtext,
  tone = 'default',
  icon,
}: StatCardProps) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-secondary">{label}</p>
        {icon ? <div className="text-secondary">{icon}</div> : null}
      </div>
      <p
        className={`mt-2 font-display text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${VALUE_TONE_CLASSES[tone]}`}
      >
        {value}
      </p>
      {subtext ? <p className="mt-1 text-xs text-secondary">{subtext}</p> : null}
    </Card>
  );
}
