export function formatCurrency(value: number, currency = 'ETB', maximumFractionDigits = 0): string {
  if (!Number.isFinite(value)) return `0 ${currency}`;
  return `${new Intl.NumberFormat('en-US', {
    maximumFractionDigits,
    minimumFractionDigits: maximumFractionDigits > 0 ? maximumFractionDigits : 0,
  }).format(value)} ${currency}`;
}

export function formatCompactCurrency(value: number, currency = 'ETB'): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B ${currency}`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M ${currency}`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(1)}K ${currency}`;
  return formatCurrency(value, currency, 0);
}

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits }).format(value);
}

export function formatPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '0%';
  return `${value.toFixed(digits)}%`;
}
