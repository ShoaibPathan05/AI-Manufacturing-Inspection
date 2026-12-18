import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RequireAuth, RequireDemoSession, RequireRole } from './guards';
import { RouteSuspense } from './RouteSuspense';

const HomePage = lazy(() =>
  import('@/features/home/HomePage').then((m) => ({ default: m.HomePage })),
);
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
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function buildAppRoutes(isDemoPrefix = false) {
  const base = isDemoPrefix ? '/demo' : '';
  return [
    {
      path: `${base}/dashboard`,
      element: (
        <RouteSuspense>
          <DashboardPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/product-images`,
      element: (
        <RouteSuspense>
          <ProductImagesPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/product-report`,
      element: <Navigate to={`${base}/quality-control?tab=reports`} replace />,
    },
    {
      path: `${base}/products`,
      element: (
        <RouteSuspense>
          <ProductsPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/products/new`,
      element: (
        <RouteSuspense>
          <ProductFormPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/products/:productId`,
      element: (
        <RouteSuspense>
          <ProductDetailPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/inspections`,
      element: <Navigate to={`${base}/inspections/continuous`} replace />,
    },
    {
      path: `${base}/inspections/new`,
      element: <Navigate to={`${base}/inspections/continuous`} replace />,
    },
    {
      path: `${base}/inspections/continuous`,
      element: (
        <RouteSuspense>
          <ContinuousScanPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/inspections/:inspectionId`,
      element: (
        <RouteSuspense>
          <InspectionResultPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/quality-control`,
      element: (
        <RouteSuspense>
          <QualityControlPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/analytics`,
      element: (
        <RouteSuspense>
          <AnalyticsPage />
        </RouteSuspense>
      ),
    },
    {
      path: `${base}/reports`,
      element: <Navigate to={`${base}/quality-control?tab=reports`} replace />,
    },
    {
      element: <RequireRole allowedRoles={['admin', 'supervisor']} title="Station Settings" />,
      children: [
        {
          path: `${base}/settings/quality-rules`,
          element: (
            <RouteSuspense>
              <SettingsPage />
            </RouteSuspense>
          ),
        },
      ],
    },
  ];
}

export const router = createBrowserRouter(
  [
    {
      path: '/',
      element: (
        <RouteSuspense>
          <HomePage />
        </RouteSuspense>
      ),
    },
    {
      path: '/login',
      element: (
        <RouteSuspense>
          <LoginPage />
        </RouteSuspense>
      ),
    },
    {
      path: '/demo',
      element: <RequireDemoSession />,
      children: [
        {
          index: true,
          element: <Navigate to="/demo/dashboard" replace />,
        },
        ...buildAppRoutes(true),
        {
          path: '*',
          element: <Navigate to="/demo/dashboard" replace />,
        },
      ],
    },
    {
      element: <RequireAuth />,
      children: [
        ...buildAppRoutes(false),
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
