export function InspectraLogo({
  inverted = false,
  showTagline = false,
  subtitle,
  compact = false,
  size = 'md',
}: {
  inverted?: boolean;
  showTagline?: boolean;
  subtitle?: string | null;
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const iconBoxSize =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-10 w-10' : 'h-9 w-9';
  const svgSize =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-9 w-9' : 'h-8 w-8';
  const wordmarkSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      {/* Canonical INSPECTRA hexagonal optical aperture emblem */}
      <span
        className={`flex ${iconBoxSize} shrink-0 items-center justify-center rounded-xl transition-colors ${
          inverted ? 'bg-[#1B5E3A] text-white' : 'bg-transparent text-[#004926]'
        }`}
      >
        <svg
          viewBox="0 0 32 32"
          className={svgSize}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M16 3.2 27.1 9.6v12.8L16 28.8 4.9 22.4V9.6L16 3.2z" />
          <circle cx="16" cy="16" r="5.2" />
          <circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none" />
          <path d="M16 7.4v2.1M16 22.5v2.1M8.8 11.9l1.8 1M21.4 19.1l1.8 1M23.2 11.9l-1.8 1M10.6 19.1l-1.8 1" />
        </svg>
      </span>

      {!compact ? (
        <span className="flex min-w-0 flex-col">
          <span
            className={`font-display ${wordmarkSize} font-bold tracking-tight leading-none ${
              inverted ? 'text-white' : 'text-[#203328]'
            }`}
          >
            inspectra
          </span>
          {subtitle ? (
            <span
              className={`mt-1 truncate text-[11px] font-medium leading-none ${
                inverted ? 'text-[#CEE6D3]' : 'text-[#4E6354]'
              }`}
            >
              {subtitle}
            </span>
          ) : showTagline ? (
            <span
              className={`mt-1 text-[11px] font-medium tracking-wide leading-none ${
                inverted ? 'text-[#CEE6D3]' : 'text-[#4E6354]'
              }`}
            >
              See Defects. Ensure Quality.
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
