import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  muted?: boolean;
}

export function Card({ children, muted = false, className = '', ...props }: CardProps) {
  return (
    <div
      className={`rounded-card border border-outline-subtle shadow-card ${
        muted ? 'bg-surface-container/60' : 'bg-surface-card'
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
