import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  FlaskConical,
  Lock,
  Mail,
  User,
  UserPlus,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import loginStationImg from '@/assets/samples/login-station.jpg';
import loginBgVideo from '@/assets/videos/login-background.mp4';
import { Button, InspectraLogo } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useScopedEntrance } from '@/lib/animations/gsapMotion';
import {
  loginFormSchema,
  signUpFormSchema,
  type LoginFormValues,
  type SignUpFormValues,
} from '@/lib/schemas/forms';

type AuthMode = 'login' | 'signup';

export function LoginPage() {
  const { signIn, signUp, enterDemoMode, isDemoMode } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const initialMode: AuthMode = searchParams.get('mode') === 'signup' ? 'signup' : 'login';
  const [authMode, setAuthMode] = useState<AuthMode>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const pageScopeRef = useRef<HTMLDivElement>(null);
  const bgVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncVideo = () => {
      const vid = bgVideoRef.current;
      if (!vid) return;
      if (mq.matches) vid.pause();
      else if (typeof vid.play === 'function') void Promise.resolve(vid.play()).catch(() => {});
    };
    syncVideo();
    mq.addEventListener?.('change', syncVideo);
    return () => mq.removeEventListener?.('change', syncVideo);
  }, []);
  useScopedEntrance(pageScopeRef, '.gsap-auth-reveal', {
    y: 12,
    duration: 0.36,
    stagger: 0.05,
    dependencies: [authMode],
  });

  useEffect(() => {
    const modeParam = searchParams.get('mode');
    if (modeParam === 'signup') setAuthMode('signup');
    else if (modeParam === 'login') setAuthMode('login');
  }, [searchParams]);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'INSPECTRA — Sign In or Explore Demo';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      email: 'operator@inspectra.io',
      password: 'demo-station-password',
      rememberStation: true,
    },
  });

  const signUpForm = useForm<SignUpFormValues>({
    resolver: zodResolver(signUpFormSchema),
    defaultValues: {
      name: '',
      email: '',
      factoryName: '',
      role: 'supervisor',
      password: '',
      confirmPassword: '',
    },
  });

  const onLoginSubmit = async (values: LoginFormValues) => {
    setAuthError(null);
    if (!isDemoMode) {
      try {
        const result = await signIn(values.email, values.password);
        notify({
          variant: 'success',
          title: 'Signed in to INSPECTRA',
          description: `Active workspace: ${result.user.email}`,
        });
        navigate(redirectTo, { replace: true });
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Production backend authentication is not configured yet.',
        );
      }
      return;
    }

    try {
      const result = await signIn(values.email, values.password);
      notify({
        variant: 'success',
        title:
          result.persistence === 'backend'
            ? 'Signed in to INSPECTRA'
            : 'Signed in to Workspace',
        description: `Active operator: ${result.user.email}`,
      });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  const onSignUpSubmit = async (values: SignUpFormValues) => {
    setAuthError(null);
    try {
      const result = await signUp({
        name: values.name,
        email: values.email,
        password: values.password,
        factoryName: values.factoryName,
        role: values.role,
      });
      notify({
        variant: 'success',
        title: 'Clean Workspace Created',
        description:
          result.persistence === 'backend'
            ? `Registered ${result.user.email} on backend.`
            : `Isolated local workspace initialized for ${result.user.email} with empty history.`,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to create account.');
    }
  };

  const handleExploreDemo = () => {
    enterDemoMode();
    notify({
      variant: 'info',
      title: 'Entered INSPECTRA Demo Mode',
      description: 'Exploring isolated sample products, inspections, and reports.',
    });
    navigate('/demo/dashboard');
  };

  return (
    <div ref={pageScopeRef} className="relative min-h-screen overflow-hidden bg-transparent">
      {/* Full-bleed looping industrial conveyor video background */}
      <video
        ref={bgVideoRef}
        src={loginBgVideo}
        poster={loginStationImg}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover"
      />
      {/* Subtle transparent scrim preserving text readability while keeping video visible */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#F8FAF5]/35 via-transparent to-[#004526]/25"
      />

      <div className="relative z-10 flex min-h-screen flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="rounded-xl bg-surface-card/65 px-3 py-1.5 backdrop-blur-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            aria-label="INSPECTRA Home"
          >
            <InspectraLogo showTagline />
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-pill border border-white/40 bg-surface-card/70 px-3.5 py-1.5 text-xs font-medium text-inverse-surface backdrop-blur-md transition-colors hover:bg-surface-card/90 hover:text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Home</span>
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-md rounded-2xl border border-white/40 bg-surface-card/72 p-6 shadow-elevated backdrop-blur-md sm:p-7">
          {/* Option Switcher: Login vs Sign Up */}
          <div
            role="tablist"
            aria-label="Account access mode"
            className="gsap-auth-reveal grid grid-cols-2 gap-1.5 rounded-2xl border border-outline-subtle bg-surface-container/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'login'}
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
              }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                authMode === 'login'
                  ? 'bg-primary text-white shadow-card'
                  : 'text-secondary hover:text-inverse-surface'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'signup'}
              onClick={() => {
                setAuthMode('signup');
                setAuthError(null);
              }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                authMode === 'signup'
                  ? 'bg-primary text-white shadow-card'
                  : 'text-secondary hover:text-inverse-surface'
              }`}
            >
              Sign Up
            </button>
          </div>

          <div className="gsap-auth-reveal mt-6">
            <h1 className="font-display text-2xl font-bold text-inverse-surface sm:text-3xl">
              {authMode === 'login'
                ? 'Sign in to inspection station'
                : 'Create your INSPECTRA workspace'}
            </h1>
            <p className="mt-1.5 text-sm text-secondary">
              {authMode === 'login'
                ? 'Restore your saved workspace, inspection history, and plant quality rules.'
                : 'Start with a clean, isolated workspace with zero pre-loaded demo records.'}
            </p>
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

          {authMode === 'login' ? (
            <form
              onSubmit={loginForm.handleSubmit(onLoginSubmit)}
              className="gsap-auth-reveal mt-5 space-y-4"
              noValidate
            >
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
                    {...loginForm.register('email')}
                    className="h-11 w-full rounded-xl border border-outline/30 bg-surface-card pl-10 pr-4 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                  />
                </div>
                {loginForm.formState.errors.email ? (
                  <p className="mt-1 text-xs text-error">
                    {loginForm.formState.errors.email.message}
                  </p>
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
                    {...loginForm.register('password')}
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
                {loginForm.formState.errors.password ? (
                  <p className="mt-1 text-xs text-error">
                    {loginForm.formState.errors.password.message}
                  </p>
                ) : null}
                {showResetHelp ? (
                  <p className="mt-2 rounded-lg bg-surface-container px-3 py-2 text-xs text-secondary">
                    If you registered locally while the backend is offline, sign in with the email
                    and password you used during Sign Up. Production deployments manage credentials
                    via the plant administrator.
                  </p>
                ) : null}
              </div>

              <label className="flex items-center gap-2.5 text-xs text-inverse-surface">
                <input
                  type="checkbox"
                  {...loginForm.register('rememberStation')}
                  className="h-4 w-4 rounded border-outline/40 accent-primary"
                />
                <span>Keep this desktop station signed in</span>
              </label>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={loginForm.formState.isSubmitting}
              >
                <span>
                  {loginForm.formState.isSubmitting ? 'Signing In...' : 'Sign In to Workstation'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          ) : (
            <form
              onSubmit={signUpForm.handleSubmit(onSignUpSubmit)}
              className="gsap-auth-reveal mt-5 space-y-3.5"
              noValidate
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="signup-name"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-name"
                      type="text"
                      placeholder="Alex Mercer"
                      {...signUpForm.register('name')}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card pl-9 pr-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                  {signUpForm.formState.errors.name ? (
                    <p className="mt-1 text-xs text-error">
                      {signUpForm.formState.errors.name.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="signup-factory"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Plant / Organization
                  </label>
                  <div className="relative">
                    <Building2
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-factory"
                      type="text"
                      placeholder="Apex Precision"
                      {...signUpForm.register('factoryName')}
                      className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card pl-9 pr-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                  {signUpForm.formState.errors.factoryName ? (
                    <p className="mt-1 text-xs text-error">
                      {signUpForm.formState.errors.factoryName.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="signup-email"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Work Email
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    placeholder="name@company.com"
                    {...signUpForm.register('email')}
                    className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                  />
                  {signUpForm.formState.errors.email ? (
                    <p className="mt-1 text-xs text-error">
                      {signUpForm.formState.errors.email.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="signup-role"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Role
                  </label>
                  <select
                    id="signup-role"
                    {...signUpForm.register('role')}
                    className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-2.5 text-xs font-medium text-inverse-surface focus:border-primary focus:outline-none"
                  >
                    <option value="supervisor">Supervisor</option>
                    <option value="operator">Operator</option>
                    <option value="inspector">Inspector</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="signup-password"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Password
                  </label>
                  <input
                    id="signup-password"
                    type="password"
                    placeholder="Min 6 characters"
                    {...signUpForm.register('password')}
                    className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                  />
                  {signUpForm.formState.errors.password ? (
                    <p className="mt-1 text-xs text-error">
                      {signUpForm.formState.errors.password.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm-password"
                    className="mb-1 block text-xs font-semibold text-inverse-surface"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="signup-confirm-password"
                    type="password"
                    placeholder="Repeat password"
                    {...signUpForm.register('confirmPassword')}
                    className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
                  />
                  {signUpForm.formState.errors.confirmPassword ? (
                    <p className="mt-1 text-xs text-error">
                      {signUpForm.formState.errors.confirmPassword.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={signUpForm.formState.isSubmitting}
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>
                  {signUpForm.formState.isSubmitting
                    ? 'Creating Workspace...'
                    : 'Create Clean Workspace'}
                </span>
              </Button>
            </form>
          )}

          {/* Option 3: Explore Demo */}
          <div className="gsap-auth-reveal mt-6 rounded-card border border-outline-subtle bg-surface-container/70 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-display text-sm font-semibold text-primary">
                  <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Explore Interactive Demo</span>
                </p>
                <p className="mt-0.5 text-xs text-secondary">
                  Preview sample inspections, localized defects, analytics, and reports without
                  creating an account.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={handleExploreDemo}
                className="shrink-0 border-primary/30 text-primary hover:bg-secondary-container/60"
              >
                <span>Explore Demo</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
