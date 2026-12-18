import { BarChart3, Camera, Home, Package, Settings } from 'lucide-react';

export interface SubNavItem {
  label: string;
  to: string;
}

export interface PrimaryTab {
  id: 'overview' | 'inspection' | 'production' | 'intelligence' | 'administration';
  label: string;
  to: string;
  icon: typeof Home;
  matchPrefixes: string[];
  children?: SubNavItem[];
}

/**
 * 5 primary sidebar navigation tabs for INSPECTRA workstation navigation.
 */
export const PRIMARY_NAV_TABS: PrimaryTab[] = [
  {
    id: 'overview',
    label: 'Overview',
    to: '/dashboard',
    icon: Home,
    matchPrefixes: ['/dashboard'],
  },
  {
    id: 'inspection',
    label: 'Continuous Inspection',
    to: '/inspections/continuous',
    icon: Camera,
    matchPrefixes: ['/inspections'],
  },
  {
    id: 'production',
    label: 'Production Management',
    to: '/products',
    icon: Package,
    matchPrefixes: ['/products', '/product-images'],
    children: [
      { label: 'Products', to: '/products' },
      { label: 'Product Images', to: '/product-images' },
    ],
  },
  {
    id: 'intelligence',
    label: 'Quality Intelligence',
    to: '/quality-control',
    icon: BarChart3,
    matchPrefixes: ['/quality-control', '/analytics'],
    children: [
      { label: 'Quality Control & History', to: '/quality-control' },
      { label: 'Defect Trends & Predictive', to: '/analytics' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    to: '/settings/quality-rules',
    icon: Settings,
    matchPrefixes: ['/settings'],
  },
];
