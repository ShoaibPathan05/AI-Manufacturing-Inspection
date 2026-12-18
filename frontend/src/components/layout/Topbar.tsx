import { Bell, ChevronDown, LogOut, Menu, Settings, ShieldCheck, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useDemoMode } from '@/hooks/useDemoMode';
import { useBackendHealth } from '@/hooks/useHealth';
import { Breadcrumbs, type BreadcrumbItem } from './PageHeader';

export function Topbar({
  title,
  breadcrumbs,
  activeProductLabel,
  onOpenMobileMenu,
}: {
  title: string;
  breadcrumbs?: BreadcrumbItem[];
  activeProductLabel?: string;
  onOpenMobileMenu: () => void;
}) {
  const { data: healthData, isLoading, isError } = useBackendHealth();
  const { user, signOut } = useAuth();
  const { demoPreviewEnabled, setDemoPreviewEnabled } = useDemoMode();
  const navigate = useNavigate();

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isOffline = isError || !healthData?.data;

  const statusPill = isLoading
    ? {
        dot: 'bg-outline',
        text: 'Checking API...',
        classes: 'border-outline/25 bg-surface-container text-secondary',
      }
    : isOffline
      ? {
          dot: 'bg-error',
          text: 'Backend Offline',
          classes: 'border-error/25 bg-error-container text-error',
        }
      : {
          dot: 'bg-primary',
          text: healthData.data.ai_model_loaded ? 'AI Engine Active' : 'API Connected',
          classes: 'border-primary/20 bg-secondary-container text-primary',
        };

  const initials = (user?.name ?? 'OP')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-4 border-b border-outline-subtle bg-surface-bright/95 px-4 py-2 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg p-2 text-inverse-surface hover:bg-surface-container lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          {breadcrumbs && breadcrumbs.length > 0 ? (
            <Breadcrumbs items={breadcrumbs} />
          ) : null}
          <h1 className="truncate font-display text-lg font-semibold text-inverse-surface sm:text-xl">
            {title}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <span className="hidden rounded-pill border border-outline/25 bg-surface-container/70 px-3 py-1 font-mono text-xs text-inverse-surface md:inline-flex">
          {activeProductLabel ?? '10ml Amber Vial · SKU-409'}
        </span>

        <span
          className={`inline-flex items-center gap-2 rounded-pill border px-3 py-1 text-xs font-semibold ${statusPill.classes}`}
          title="Live backend /health status"
        >
          <span className={`h-2 w-2 rounded-full ${statusPill.dot}`} aria-hidden="true" />
          <span className="hidden sm:inline">{statusPill.text}</span>
          <span className="sm:hidden">{isOffline ? 'Offline' : 'Active'}</span>
        </span>

        {/* Notifications Popover */}
        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              setNotificationsOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-outline-subtle bg-surface-card text-secondary transition-colors hover:bg-surface-container hover:text-inverse-surface"
            aria-label="Station notifications"
            aria-expanded={notificationsOpen}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {isOffline ? (
              <span
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-warning"
                aria-hidden="true"
              />
            ) : null}
          </button>

          {notificationsOpen ? (
            <div className="absolute right-0 mt-2 w-80 rounded-card border border-outline-subtle bg-surface-card p-3.5 shadow-elevated">
              <div className="flex items-center justify-between border-b border-outline-subtle pb-2">
                <p className="font-display text-sm font-semibold text-inverse-surface">
                  Station Notifications
                </p>
                <span className="font-mono text-[11px] text-secondary">
                  {isOffline ? '1 notice' : 'Connected'}
                </span>
              </div>
              <div className="mt-2.5 space-y-2.5 text-xs">
                {isOffline ? (
                  <div className="rounded-xl border border-warning/20 bg-warning-container/50 p-2.5">
                    <p className="font-semibold text-warning">Backend API Unreachable</p>
                    <p className="mt-0.5 text-secondary">
                      FastAPI `/health` did not respond. Toggle synthetic demo preview below to
                      explore interactive screens.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDemoPreviewEnabled(!demoPreviewEnabled)}
                      className="mt-2 font-semibold text-primary hover:underline"
                    >
                      {demoPreviewEnabled ? 'Disable Demo Preview' : 'Enable Demo Preview'}
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-primary/15 bg-secondary-container/40 p-2.5">
                    <p className="font-semibold text-primary">AI Inspection Engine Online</p>
                    <p className="mt-0.5 text-secondary">
                      Connected to FastAPI backend ({healthData?.data?.version ?? 'v1'}).
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* User Profile & Role Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev);
              setNotificationsOpen(false);
            }}
            className="flex items-center gap-2 rounded-full border border-outline-subtle bg-surface-card py-1 pl-1.5 pr-2.5 transition-colors hover:bg-surface-container"
            aria-label="User profile menu"
            aria-expanded={profileOpen}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
              {initials}
            </span>
            <div className="hidden text-left xl:block">
              <p className="text-xs font-semibold leading-tight text-inverse-surface">
                {user?.name ?? 'Station Operator'}
              </p>
              <p className="text-[11px] capitalize leading-tight text-secondary">
                {user?.role ?? 'operator'}
              </p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
          </button>

          {profileOpen ? (
            <div className="absolute right-0 mt-2 w-64 rounded-card border border-outline-subtle bg-surface-card p-3 shadow-elevated">
              <div className="border-b border-outline-subtle pb-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-inverse-surface">
                    {user?.name ?? 'Station Operator'}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-pill bg-secondary-container px-2 py-0.5 text-[10px] font-semibold capitalize text-primary">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {user?.role ?? 'operator'}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-secondary">{user?.email}</p>
                <p className="mt-0.5 truncate text-[11px] text-outline">
                  {user?.station_label}
                </p>
              </div>

              <div className="mt-2 space-y-1 text-xs">
                <Link
                  to="/settings/quality-rules"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-inverse-surface hover:bg-surface-container"
                >
                  <Settings className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                  <span>Station Settings</span>
                </Link>
                <Link
                  to="/login"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-inverse-surface hover:bg-surface-container"
                >
                  <User className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                  <span>Switch Operator</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    signOut();
                    navigate('/login');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-medium text-error hover:bg-error-container/40"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
