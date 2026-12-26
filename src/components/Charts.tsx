import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HistogramBin, ScenarioResult, TierBreakdown } from '../types';
import { formatCompactCurrency, formatCurrency, formatNumber, formatPercent } from '../lib/format';

const axisTickStyle = { fontSize: 10.5, fill: 'var(--muted)' };
const gridStroke = 'var(--border)';

const tooltipBoxStyle: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border-strong)',
  borderRadius: 9,
  fontSize: 11.5,
  color: 'var(--text)',
  boxShadow: '0 8px 24px -8px rgba(0, 0, 0, 0.35)',
};

export const ProbabilityDistributionChart: React.FC<{
  tiers: TierBreakdown[];
  currency: string;
}> = ({ tiers, currency }) => {
  const data = tiers.map((t) => ({
    label: formatNumber(t.amount),
    amount: t.amount,
    probability: Number(t.probability.toFixed(2)),
  }));

  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="probFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.38} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis dataKey="label" tick={axisTickStyle} tickLine={false} axisLine={false} />
          <YAxis
            tick={axisTickStyle}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `${v}%`}
          />
          <Tooltip
            contentStyle={tooltipBoxStyle}
            formatter={(val) => [`${Number(val).toFixed(2)}%`, 'Probability']}
            labelFormatter={(label) => `${label} ${currency}`}
          />
          <Area
            type="monotone"
            dataKey="probability"
            stroke="#10b981"
            strokeWidth={2.2}
            fill="url(#probFill)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export const DonorsByTierChart: React.FC<{
  tiers: TierBreakdown[];
  currency: string;
}> = ({ tiers, currency }) => {
  const data = tiers.map((t) => ({
    label: formatNumber(t.amount),
    donors: Math.round(t.expectedDonors),
  }));

  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis dataKey="label" tick={axisTickStyle} tickLine={false} axisLine={false} />
          <YAxis tick={axisTickStyle} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={tooltipBoxStyle}
            formatter={(val) => [formatNumber(Number(val)), 'Expected Donors']}
            labelFormatter={(label) => `${label} ${currency}`}
          />
          <Bar dataKey="donors" fill="#06b6d4" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const RevenueByTierChart: React.FC<{
  tiers: TierBreakdown[];
  currency: string;
}> = ({ tiers, currency }) => {
  const data = tiers.map((t) => ({
    label: formatNumber(t.amount),
    revenue: Math.round(t.expectedRevenue),
    share: Number(t.revenueShare.toFixed(1)),
  }));

  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis dataKey="label" tick={axisTickStyle} tickLine={false} axisLine={false} />
          <YAxis
            tick={axisTickStyle}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) =>
              v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`
            }
          />
          <Tooltip
            contentStyle={tooltipBoxStyle}
            formatter={(val, name) =>
              name === 'revenue'
                ? [formatCurrency(Number(val), currency), 'Expected Revenue']
                : [`${val}%`, 'Share']
            }
            labelFormatter={(label) => `${label} ${currency}`}
          />
          <Bar dataKey="revenue" fill="#10b981" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const SimulationHistogramChart: React.FC<{
  bins: HistogramBin[];
  target: number;
  currency: string;
}> = ({ bins, target, currency }) => {
  // Find nearest bin label for target reference line
  const nearestTargetBin =
    bins.length > 0
      ? bins.reduce((best, cur) =>
          Math.abs(cur.mid - target) < Math.abs(best.mid - target) ? cur : best
        )
      : null;

  const targetInRange =
    bins.length > 0 && target >= bins[0].min && target <= bins[bins.length - 1].max;

  return (
    <div className="chart-box tall">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={bins} margin={{ top: 18, right: 16, left: -6, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis
            dataKey="label"
            tick={axisTickStyle}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={axisTickStyle}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `${v}%`}
          />
          <Tooltip
            contentStyle={tooltipBoxStyle}
            formatter={(val, _name, item) => [
              `${Number(val).toFixed(2)}% (${formatNumber(item?.payload?.count ?? 0)} runs)`,
              'Frequency',
            ]}
            labelFormatter={(_label, payload) => {
              const p = payload?.[0]?.payload as HistogramBin | undefined;
              if (!p) return '';
              return `${formatCompactCurrency(p.min, currency)} – ${formatCompactCurrency(p.max, currency)}`;
            }}
          />
          {targetInRange && nearestTargetBin && (
            <ReferenceLine
              x={nearestTargetBin.label}
              stroke="#fbbf24"
              strokeWidth={2}
              strokeDasharray="4 4"
              label={{
                value: `Target ${formatCompactCurrency(target, currency)}`,
                position: 'top',
                fill: '#fbbf24',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Bar dataKey="frequency" radius={[5, 5, 0, 0]} isAnimationActive={false}>
            {bins.map((entry, idx) => (
              <Cell
                key={`bin-${idx}`}
                fill={entry.meetsTarget ? '#10b981' : '#3b82f6'}
                fillOpacity={entry.meetsTarget ? 0.92 : 0.72}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const ScenarioComparisonChart: React.FC<{
  scenarios: ScenarioResult[];
  target: number;
  currency: string;
  labels: Record<ScenarioResult['id'], string>;
}> = ({ scenarios, target, currency, labels }) => {
  const data = scenarios.map((s) => ({
    name: labels[s.id],
    expectedTotal: Math.round(s.expectedTotal),
    p10: Math.round(s.p10),
    p90: Math.round(s.p90),
    odds: Number(s.targetProbability.toFixed(1)),
  }));

  return (
    <div className="chart-box tall">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 18, right: 16, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis dataKey="name" tick={axisTickStyle} tickLine={false} axisLine={false} />
          <YAxis
            tick={axisTickStyle}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) =>
              v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`
            }
          />
          <Tooltip
            contentStyle={tooltipBoxStyle}
            formatter={(val, name) => {
              const labelMap: Record<string, string> = {
                p10: 'P10 (Downside)',
                expectedTotal: 'Expected Total',
                p90: 'P90 (Upside)',
              };
              return [formatCurrency(Number(val), currency), labelMap[String(name)] ?? String(name)];
            }}
          />
          <ReferenceLine
            y={target}
            stroke="#fbbf24"
            strokeWidth={2}
            strokeDasharray="5 4"
            label={{
              value: `Target (${formatCompactCurrency(target, currency)})`,
              position: 'insideTopRight',
              fill: '#fbbf24',
              fontSize: 11,
              fontWeight: 600,
            }}
          />
          <Bar dataKey="p10" fill="#64748b" radius={[5, 5, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="expectedTotal" fill="#10b981" radius={[5, 5, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="p90" fill="#06b6d4" radius={[5, 5, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const OddsMiniBadge: React.FC<{ probability: number }> = ({ probability }) => {
  const cls = probability >= 75 ? 'emerald' : probability >= 35 ? 'amber' : 'rose';
  return <span className={`badge ${cls}`}>{formatPercent(probability, 1)}</span>;
};
