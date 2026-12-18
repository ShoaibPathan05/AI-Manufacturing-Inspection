import {
  ChevronDown,
  ChevronRight,
  Home,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { InspectraLogo } from '@/components/ui';
import { useAppPath } from '@/hooks/useAppPath';
import { useAuth } from '@/hooks/useAuth';
import { PRIMARY_NAV_TABS, type PrimaryTab, type SubNavItem } from './navConfig';

function stripDemoPrefix(pathname: string): string {
  if (pathname === '/demo') return '/dashboard';
  return pathname.startsWith('/demo/') ? pathname.slice(5) : pathname;
}

function isPathInTab(pathname: string, tab: PrimaryTab): boolean {
  const normalized = stripDemoPrefix(pathname);
  return tab.matchPrefixes.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

function isSubItemActive(pathname: string, _search: string, sub: SubNavItem): boolean {
  const normalized = stripDemoPrefix(pathname);
  if (sub.to === '/analytics') {
    return normalized === '/analytics';
  }
  if (sub.to === '/product-report') {
    return normalized === '/product-report' || normalized === '/reports';
  }
  return normalized === sub.to || normalized.startsWith(`${sub.to}/`);
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { user, isDemoSession, signOut } = useAuth();
  const appPath = useAppPath();
  const navigate = useNavigate();
  const location = useLocation();

  const activeTabId = useMemo(() => {
    const found = PRIMARY_NAV_TABS.find((tab) => isPathInTab(location.pathname, tab));
    return found?.id ?? 'overview';
  }, [location.pathname]);

  const [expandedTabId, setExpandedTabId] = useState<PrimaryTab['id'] | null>(activeTabId);

  useEffect(() => {
    setExpandedTabId(activeTabId);
  }, [activeTabId]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSignOut = () => {
    signOut();
    onCloseMobile();
    navigate('/login');
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const isRail = collapsed && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col justify-between bg-[#F2F4EE] px-3 py-4 text-inverse-surface">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Brand Lockup & Collapse Toggle */}
          <div
            className={`flex items-center pb-5 ${
              isRail ? 'flex-col gap-2.5 px-0' : 'justify-between px-1.5'
            }`}
          >
            <NavLink
              to={appPath('/dashboard')}
              onClick={onCloseMobile}
              className="flex items-center focus-visible:rounded-xl"
              title="INSPECTRA Dashboard"
              aria-label="INSPECTRA"
            >
              <InspectraLogo
                compact={isRail}
                size="sm"
                subtitle={!isRail ? (user?.factory_name ?? 'See Defects. Ensure Quality.') : null}
              />
            </NavLink>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                className="rounded-lg p-1.5 text-secondary hover:bg-surface-container"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleCollapse}
                className="rounded-lg p-1.5 text-secondary transition-colors hover:bg-surface-container hover:text-inverse-surface"
                aria-label={isRail ? 'Expand sidebar' : 'Collapse sidebar'}
                title={isRail ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {isRail ? (
                  <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {/* 5 Primary Navigation Tabs */}
          <nav aria-label="Primary navigation" className="space-y-1.5">
            {PRIMARY_NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const hasChildren = Boolean(tab.children && tab.children.length > 0);
              const isTabActive = activeTabId === tab.id;
              const isExpanded = !isRail && hasChildren && expandedTabId === tab.id;

              if (!hasChildren) {
                return (
                  <NavLink
                    key={tab.id}
                    to={appPath(tab.to)}
                    onClick={onCloseMobile}
                    title={isRail ? tab.label : undefined}
                    className={`flex items-center rounded-xl py-2.5 text-sm font-medium transition-colors ${
                      isRail ? 'justify-center px-2' : 'gap-3 px-3'
                    } ${
                      isTabActive
                        ? 'bg-primary text-white shadow-card'
                        : 'text-inverse-surface/85 hover:bg-surface-container hover:text-inverse-surface'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {!isRail ? <span className="truncate">{tab.label}</span> : null}
                  </NavLink>
                );
              }

              return (
                <div key={tab.id} className="space-y-1">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    title={isRail ? tab.label : undefined}
                    onClick={() => {
                      if (isRail) {
                        navigate(appPath(tab.to));
                        onCloseMobile();
                        return;
                      }
                      setExpandedTabId((prev) => (prev === tab.id ? null : tab.id));
                    }}
                    className={`flex w-full items-center rounded-xl py-2.5 text-sm font-medium transition-colors ${
                      isRail ? 'justify-center px-2' : 'justify-between gap-2 px-3'
                    } ${
                      isTabActive
                        ? 'bg-primary text-white shadow-card'
                        : 'text-inverse-surface/85 hover:bg-surface-container hover:text-inverse-surface'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!isRail ? <span className="truncate">{tab.label}</span> : null}
                    </span>
                    {!isRail ? (
                      isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                      )
                    ) : null}
                  </button>

                  {isExpanded && tab.children ? (
                    <div className="ml-4 space-y-0.5 border-l border-outline/25 pl-2.5">
                      {tab.children.map((sub) => {
                        const subActive = isSubItemActive(location.pathname, location.search, sub);
                        return (
                          <NavLink
                            key={sub.to}
                            to={appPath(sub.to)}
                            onClick={onCloseMobile}
                            className={`block rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              subActive
                                ? 'bg-secondary-container font-semibold text-primary'
                                : 'text-secondary hover:bg-surface-container hover:text-inverse-surface'
                            }`}
                          >
                            {sub.label}
                          </NavLink>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Operator Summary */}
        <div className="mt-4 border-t border-outline-subtle pt-3">
          {isDemoSession && !isRail ? (
            <div className="mb-2.5 space-y-2 rounded-xl border border-warning/25 bg-warning-container/60 p-2.5">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-warning">
                DEMO MODE
              </p>
              <p className="text-[11px] leading-snug text-secondary">
                Simulated sample data. Isolated from real workspaces.
              </p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <Link
                  to="/login?mode=signup"
                  onClick={onCloseMobile}
                  className="inline-flex items-center gap-1 rounded-pill bg-primary px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-primary-container"
                >
                  <UserPlus className="h-3 w-3" aria-hidden="true" />
                  <span>Create Account</span>
                </Link>
                <Link
                  to="/"
                  onClick={onCloseMobile}
                  className="inline-flex items-center gap-1 rounded-pill border border-outline/25 bg-white px-2.5 py-1 text-[10px] font-semibold text-inverse-surface hover:bg-surface-container"
                >
                  <Home className="h-3 w-3" aria-hidden="true" />
                  <span>Home</span>
                </Link>
              </div>
            </div>
          ) : null}

          {!isRail ? (
            <div className="px-1.5">
              <p className="truncate text-sm font-semibold text-inverse-surface">
                {user?.name ?? 'Station Operator'}
              </p>
              <p className="truncate text-xs text-secondary">
                {user?.station_label ?? 'INSPECTRA Workstation'}
              </p>
            </div>
          ) : null}

          <button
            type="button"
            onClick={handleSignOut}
            title={isRail ? (isDemoSession ? 'Exit Demo' : 'Sign Out') : undefined}
            className={`mt-2.5 flex w-full items-center rounded-xl py-2 text-xs font-medium text-secondary transition-colors hover:bg-surface-container hover:text-inverse-surface ${
              isRail ? 'justify-center px-2' : 'gap-2 px-2.5'
            }`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!isRail ? <span>{isDemoSession ? 'Exit Demo' : 'Sign Out'}</span> : null}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden shrink-0 border-r border-outline-subtle transition-[width] duration-200 lg:block ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarBody(false)}</div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-inverse-surface/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] border-r border-outline-subtle shadow-elevated">
            {renderSidebarBody(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
