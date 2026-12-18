import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowRight, Eye, EyeOff, Info, Lock, Mail, Scan } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router-dom';
import loginStationImg from '@/assets/samples/login-station.jpg';
import { Button } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { loginFormSchema, type LoginFormValues } from '@/lib/schemas/forms';

export function LoginPage() {
  const { signInDemo, isDemoMode } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [showPassword, setShowPassword] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      email: 'elena.vance@purepacklabs.com',
      password: 'demo-station-password',
      rememberStation: true,
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setAuthError(null);
    if (!isDemoMode) {
      setAuthError(
        'Production backend authentication is not configured yet. Enable VITE_DEMO_AUTH=true for demo access.',
      );
      return;
    }

    // Brief realistic async state for UI feedback before entering demo workstation
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    signInDemo(values.email, 'supervisor');
    notify({
      variant: 'success',
      title: 'Signed in (Demo Workstation)',
      description: `Active operator: ${values.email}`,
    });
    navigate(redirectTo, { replace: true });
  };

  return (
    <div className="grid min-h-screen bg-surface-card lg:grid-cols-2">
      {/* Left: Station Sign-In Form */}
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-white shadow-card">
            <Scan className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <span className="block font-display text-lg font-bold leading-tight text-inverse-surface">
              OptiGrade
            </span>
            <span className="block text-xs text-secondary">AI Quality Inspection</span>
          </div>
        </div>

        <div className="mx-auto my-10 w-full max-w-md">
          <h1 className="font-display text-3xl font-bold text-inverse-surface">
            Sign in to inspection station
          </h1>
          <p className="mt-2 text-sm text-secondary">
            Access continuous optical scanning, reference image calibration, and daily defect
            reports.
          </p>

          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-primary/20 bg-secondary-container/50 px-3.5 py-2.5 text-xs text-primary">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Demo Sign-In Mode:</strong> Backend user authentication is not yet active in
              API v1. Signing in launches a controlled local operator session.
            </span>
          </div>

          {authError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-error/25 bg-error-container px-3.5 py-2.5 text-xs text-error"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold text-inverse-surface"
              >
                Work email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  {...register('email')}
                  className="h-11 w-full rounded-xl border border-outline/30 bg-surface-card pl-10 pr-4 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                />
              </div>
              {errors.email ? (
                <p className="mt-1 text-xs text-error">{errors.email.message}</p>
              ) : null}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="text-xs font-semibold text-inverse-surface"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowResetHelp((prev) => !prev)}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  {...register('password')}
                  className="h-11 w-full rounded-xl border border-outline/30 bg-surface-card pl-10 pr-10 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-outline hover:text-inverse-surface"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password ? (
                <p className="mt-1 text-xs text-error">{errors.password.message}</p>
              ) : null}
              {showResetHelp ? (
                <p className="mt-2 rounded-lg bg-surface-container px-3 py-2 text-xs text-secondary">
                  In Demo Auth Mode, enter any valid work email and password (6+ chars). Production
                  deployments manage credentials via the plant administrator.
                </p>
              ) : null}
            </div>

            <label className="flex items-center gap-2.5 text-xs text-inverse-surface">
              <input
                type="checkbox"
                {...register('rememberStation')}
                className="h-4 w-4 rounded border-outline/40 accent-primary"
              />
              <span>Keep this desktop station signed in</span>
            </label>

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              <span>{isSubmitting ? 'Signing In...' : 'Sign In to Workstation'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </div>

        <div className="flex items-center justify-between border-t border-outline-subtle pt-4 text-xs text-secondary">
          <span>PurePack Labs · Plant 04</span>
          <span className="font-mono">v1.0-demo</span>
        </div>
      </div>

      {/* Right: Manufacturing Quality Inspection Photograph */}
      <div className="relative hidden overflow-hidden bg-surface-container lg:block">
        <img
          src={loginStationImg}
          alt="Quality engineers inspecting manufacturing vials under optical ring-light microscopes"
          className="h-full w-full object-cover"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-inverse-surface/75 via-inverse-surface/15 to-transparent"
          aria-hidden="true"
        />
        <div className="absolute bottom-8 left-8 right-8 rounded-card border border-outline-subtle bg-surface-card/95 p-6 shadow-elevated backdrop-blur-sm">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-primary">
            <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
            <span>Continuous Vision Pipeline</span>
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold text-inverse-surface">
            Every scratch, crack, and dent flagged in milliseconds.
          </h2>
          <p className="mt-1.5 text-sm text-secondary">
            Compare units on the conveyor against uploaded golden-sample product reference images
            with transparent 0–100 grading and human-in-the-loop review.
          </p>
        </div>
      </div>
    </div>
  );
}
