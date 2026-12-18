import { RouterProvider } from 'react-router-dom';
import { router } from '@/routes/router';
import { AppErrorBoundary } from './AppErrorBoundary';
import { AppProviders } from './providers';

export function App() {
  return (
    <AppErrorBoundary>
      <AppProviders>
        <RouterProvider
          router={router}
          future={{ v7_startTransition: true }}
        />
      </AppProviders>
    </AppErrorBoundary>
  );
}
