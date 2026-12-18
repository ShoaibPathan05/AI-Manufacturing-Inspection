import { useState, type ReactNode } from 'react';
import type { BreadcrumbItem } from './PageHeader';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export function AppShell({
  title,
  breadcrumbs,
  activeProductLabel,
  children,
}: {
  title: string;
  breadcrumbs?: BreadcrumbItem[];
  activeProductLabel?: string;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex min-h-screen bg-surface text-inverse-surface">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          title={title}
          breadcrumbs={breadcrumbs}
          activeProductLabel={activeProductLabel}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
