import type { ReactNode } from 'react';
import { Card } from './Card';

export function FilterBar({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <Card className={`flex flex-wrap items-center gap-3 p-3.5 ${className}`}>
      {children}
    </Card>
  );
}
