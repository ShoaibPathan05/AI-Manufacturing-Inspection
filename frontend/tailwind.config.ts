import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: 'var(--color-primary)',
          container: 'var(--color-primary-container)',
          foreground: 'var(--color-on-primary)',
        },
        secondary: {
          DEFAULT: 'var(--color-secondary)',
          container: 'var(--color-secondary-container)',
          foreground: 'var(--color-on-secondary)',
        },
        tertiary: {
          DEFAULT: 'var(--color-tertiary)',
          container: 'var(--color-tertiary-container)',
          foreground: 'var(--color-on-tertiary)',
        },
        surface: {
          DEFAULT: 'var(--color-surface)',
          bright: 'var(--color-surface-bright)',
          container: 'var(--color-surface-container)',
          card: 'var(--color-surface-card)',
        },
        background: 'var(--color-background)',
        outline: {
          DEFAULT: 'var(--color-outline)',
          subtle: 'var(--color-outline-subtle)',
        },
        warning: {
          DEFAULT: 'var(--color-warning)',
          container: 'var(--color-warning-container)',
        },
        error: {
          DEFAULT: 'var(--color-error)',
          container: 'var(--color-error-container)',
        },
        inverse: {
          primary: 'var(--color-inverse-primary)',
          surface: 'var(--color-inverse-surface)',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"Commissioner"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        card: '0.875rem',
        pill: '9999px',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(46, 49, 46, 0.04)',
        elevated: '0 8px 24px -4px rgba(46, 49, 46, 0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
