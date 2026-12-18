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
 * Exactly 5 primary sidebar navigation tabs per OptiGrade navigation architecture.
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
    label: 'Inspection',
    to: '/inspections/new',
    icon: Camera,
    matchPrefixes: ['/inspections'],
    children: [
      { label: 'Continuous Scan', to: '/inspections/new?mode=preview' },
      { label: 'Image Upload', to: '/inspections/new?mode=upload' },
      { label: 'Webcam Capture', to: '/inspections/new?mode=webcam' },
      { label: 'Inspection Results', to: '/quality-control?view=results' },
    ],
  },
  {
    id: 'production',
    label: 'Production Management',
    to: '/products',
    icon: Package,
    matchPrefixes: ['/products', '/product-images', '/batches'],
    children: [
      { label: 'Products', to: '/products' },
      { label: 'Product Images', to: '/product-images' },
      { label: 'Batches', to: '/batches' },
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
      { label: 'Analytics & Predictive', to: '/analytics' },
      { label: 'Root Cause Analysis', to: '/analytics/root-cause' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    to: '/product-report',
    icon: Settings,
    matchPrefixes: ['/product-report', '/reports', '/settings'],
    children: [
      { label: 'Product Reports', to: '/product-report' },
      { label: 'Quality Rules & Settings', to: '/settings/quality-rules' },
      { label: 'Camera Configuration', to: '/settings/cameras' },
    ],
  },
];
