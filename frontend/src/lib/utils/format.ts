/**
 * Formats an ISO 8601 UTC timestamp in the user's local timezone.
 */
export function formatLocalTimestamp(isoString: string | null | undefined): string {
  if (!isoString) return 'Not available';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Formats nullable numeric metrics without substituting 0 for missing values.
 */
export function formatMetric(
  value: number | null | undefined,
  options?: { suffix?: string; decimals?: number },
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Not available';
  }
  const decimals = options?.decimals ?? 1;
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(decimals);
  return options?.suffix ? `${formatted}${options.suffix}` : formatted;
}

/**
 * Formats normalized confidence or anomaly score (0..1) as percentage string.
 */
export function formatConfidence(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'Not available';
  }
  return `${Math.round(value * 100)}%`;
}
