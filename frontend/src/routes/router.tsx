import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RequireAuth, RequireRole } from './guards';
import { RouteSuspense } from './RouteSuspense';

const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ProductsPage = lazy(() =>
  import('@/features/products/ProductsPage').then((m) => ({ default: m.ProductsPage })),
);
const ProductFormPage = lazy(() =>
  import('@/features/products/ProductFormPage').then((m) => ({ default: m.ProductFormPage })),
);
const ProductDetailPage = lazy(() =>
  import('@/features/products/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })),
);
const ProductImagesPage = lazy(() =>
  import('@/features/products/ProductImagesPage').then((m) => ({ default: m.ProductImagesPage })),
);
const BatchesPage = lazy(() =>
  import('@/features/batches/BatchesPage').then((m) => ({ default: m.BatchesPage })),
);
const BatchDetailPage = lazy(() =>
  import('@/features/batches/BatchDetailPage').then((m) => ({ default: m.BatchDetailPage })),
);
const ContinuousScanPage = lazy(() =>
  import('@/features/inspection/ContinuousScanPage').then((m) => ({
    default: m.ContinuousScanPage,
  })),
);
const InspectionResultPage = lazy(() =>
  import('@/features/inspection/InspectionResultPage').then((m) => ({
    default: m.InspectionResultPage,
  })),
);
const QualityControlPage = lazy(() =>
  import('@/features/quality/QualityControlPage').then((m) => ({
    default: m.QualityControlPage,
  })),
);
const AnalyticsPage = lazy(() =>
  import('@/features/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);
const RootCausePage = lazy(() =>
  import('@/features/analytics/RootCausePage').then((m) => ({ default: m.RootCausePage })),
);
const ProductReportPage = lazy(() =>
  import('@/features/reports/ProductReportPage').then((m) => ({ default: m.ProductReportPage })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const CameraSettingsPage = lazy(() =>
  import('@/features/settings/CameraSettingsPage').then((m) => ({
    default: m.CameraSettingsPage,
  })),
);

export const router = createBrowserRouter(
  [
    {
      path: '/login',
      element: (
        <RouteSuspense>
          <LoginPage />
        </RouteSuspense>
      ),
    },
    {
      element: <RequireAuth />,
      children: [
        {
          path: '/',
          element: <Navigate to="/dashboard" replace />,
        },
        {
          path: '/dashboard',
          element: (
            <RouteSuspense>
              <DashboardPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/product-images',
          element: (
            <RouteSuspense>
              <ProductImagesPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/product-report',
          element: (
            <RouteSuspense>
              <ProductReportPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/products',
          element: (
            <RouteSuspense>
              <ProductsPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/products/new',
          element: (
            <RouteSuspense>
              <ProductFormPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/products/:productId',
          element: (
            <RouteSuspense>
              <ProductDetailPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/batches',
          element: (
            <RouteSuspense>
              <BatchesPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/batches/:batchId',
          element: (
            <RouteSuspense>
              <BatchDetailPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/inspections',
          element: <Navigate to="/inspections/new" replace />,
        },
        {
          path: '/inspections/new',
          element: (
            <RouteSuspense>
              <ContinuousScanPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/inspections/:inspectionId',
          element: (
            <RouteSuspense>
              <InspectionResultPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/quality-control',
          element: (
            <RouteSuspense>
              <QualityControlPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/analytics',
          element: (
            <RouteSuspense>
              <AnalyticsPage />
            </RouteSuspense>
          ),
        },
        {
          path: '/analytics/root-cause',
          element: (
            <RouteSuspense>
              <RootCausePage />
            </RouteSuspense>
          ),
        },
        {
          path: '/reports',
          element: (
            <RouteSuspense>
              <ProductReportPage />
            </RouteSuspense>
          ),
        },
        {
          element: <RequireRole allowedRoles={['admin', 'supervisor']} title="Station Settings" />,
          children: [
            {
              path: '/settings/quality-rules',
              element: (
                <RouteSuspense>
                  <SettingsPage />
                </RouteSuspense>
              ),
            },
            {
              path: '/settings/cameras',
              element: (
                <RouteSuspense>
                  <CameraSettingsPage />
                </RouteSuspense>
              ),
            },
          ],
        },
        {
          path: '*',
          element: <Navigate to="/dashboard" replace />,
        },
      ],
    },
  ],
  {
    future: {
      v7_relativeSplatPath: true,
    },
  },
);
