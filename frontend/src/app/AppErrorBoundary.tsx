import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Card } from '@/components/ui';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected UI error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('INSPECTRA UI ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-surface p-6">
          <Card className="w-full max-w-md border-error/25 p-6 text-center shadow-elevated">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-error">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-lg font-bold text-inverse-surface">
              Workstation View Interrupted
            </h1>
            <p className="mt-1.5 text-sm text-secondary">{this.state.message}</p>
            <div className="mt-5 flex justify-center gap-2.5">
              <Button
                variant="secondary"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  window.location.assign('/dashboard');
                }}
              >
                Return to Overview
              </Button>
              <Button variant="primary" onClick={() => window.location.reload()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Reload</span>
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
