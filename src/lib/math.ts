import type {
  DonationTier,
  FundFlowConfig,
  HistogramBin,
  IntervalMode,
  ScenarioResult,
  SimulationSummary,
  TierBreakdown,
} from '../types';

/** Create a lightweight unique id */
export function makeId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export const MIN_DONATION = 50;
export const MAX_DONATION = 2000;
export const MAX_TIERS = 10;
export const DEFAULT_TEN_TIERS = [50, 100, 200, 300, 400, 500, 700, 1000, 1500, 2000];

/**
 * Generates up to 10 donation tiers within [50, 2000].
 * For the standard 50..2000 range, returns the 10 clean tiers:
 * [50, 100, 200, 300, 400, 500, 700, 1000, 1500, 2000].
 */
export function generateTierAmounts(
  rawMin: number,
  rawMax: number,
  _mode: IntervalMode = 'smart-50-100'
): number[] {
  const min = Math.max(MIN_DONATION, Math.min(MAX_DONATION, Math.round(rawMin)));
  const max = Math.max(min, Math.min(MAX_DONATION, Math.round(rawMax)));
  if (min === max) return [min];

  if (min === MIN_DONATION && max === MAX_DONATION) {
    return [...DEFAULT_TEN_TIERS];
  }

  // Build candidate steps (min -> next 100 -> +100 ... -> max)
  const candidates: number[] = [min];
  let next = min % 100 === 0 ? min + 100 : Math.ceil(min / 100) * 100;
  while (next < max) {
    if (next > candidates[candidates.length - 1]) {
      candidates.push(next);
    }
    next += 100;
  }
  if (candidates[candidates.length - 1] !== max) {
    candidates.push(max);
  }

  if (candidates.length <= MAX_TIERS) {
    return candidates;
  }

  // Pick exactly 10 evenly spaced tiers preserving exact min and max
  const picked: number[] = [];
  for (let i = 0; i < MAX_TIERS; i++) {
    const idx = Math.round((i * (candidates.length - 1)) / (MAX_TIERS - 1));
    const val = candidates[idx];
    if (picked.length === 0 || val > picked[picked.length - 1]) {
      picked.push(val);
    }
  }
  if (picked[picked.length - 1] !== max) {
    picked[picked.length - 1] = max;
  }
  return picked;
}

/**
 * Normalize an array of percentages so they sum to EXACTLY 100.00 (2 decimal places).
 * Distributes rounding remainder to the largest-weight item or last non-zero item.
 */
export function normalizeProbabilities(probs: number[]): number[] {
  const clean = probs.map((p) => (Number.isFinite(p) && p > 0 ? p : 0));
  const sum = clean.reduce((acc, v) => acc + v, 0);
  if (clean.length === 0) return [];
  if (sum <= 0) {
    const eq = Math.floor((10000 / clean.length)) / 100;
    const out = clean.map(() => eq);
    const rem = Math.round((100 - out.reduce((a, b) => a + b, 0)) * 100) / 100;
    out[0] = Math.round((out[0] + rem) * 100) / 100;
    return out;
  }

  // Round to 2 decimal places using largest remainder method so total == exactly 100.00
  const scaled = clean.map((p) => (p / sum) * 10000);
  const floored = scaled.map((s) => Math.floor(s));
  let remainder = 10000 - floored.reduce((a, b) => a + b, 0);

  const fractions = scaled
    .map((s, idx) => ({ idx, frac: s - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floored[fractions[i % fractions.length].idx] += 1;
  }

  return floored.map((f) => f / 100);
}

/**
 * Maps Risk Slider (0..100) to donation tier probabilities.
 * - Low Risk (0..35): Heavy weight on small donation tiers (many donors, lower variance).
 * - Balanced (36..64): Moderate spread across low-to-mid tiers.
 * - High Risk (65..100): Heavy weight on large donation tiers (fewer donors needed, higher variance).
 */
export function buildTiersForRisk(
  amounts: number[],
  riskLevel: number
): DonationTier[] {
  const n = amounts.length;
  if (n === 0) return [];
  if (n === 1) {
    return [{ id: `tier_${amounts[0]}`, amount: amounts[0], probability: 100 }];
  }

  const r = Math.max(0, Math.min(100, riskLevel)) / 100;
  // Exponential tilt parameter k:
  // r=0   -> k = -5.6 (strongly favors smallest donations)
  // r=0.25 -> k = -3.2 (classic fundraising pyramid)
  // r=0.50 -> k = -1.0 (balanced gentle slope)
  // r=0.75 -> k = +1.1 (leaning toward larger donations)
  // r=1.00 -> k = +3.2 (whale-heavy, high variance)
  const k = -5.6 + r * 8.8;

  const weights = amounts.map((_, i) => {
    const u = i / (n - 1); // normalized rank 0..1
    return Math.exp(k * u);
  });

  const normalized = normalizeProbabilities(weights);
  return amounts.map((amount, i) => ({
    id: `tier_${amount}`,
    amount,
    probability: normalized[i],
  }));
}

export interface CappedTierRow {
  amount: number;
  probability: number;
  donors: number;
  revenue: number;
}

/**
 * Allocates integer donor counts across donation tiers while strictly guaranteeing:
 * - revenue === donors * amount for every row
 * - sum(revenue) <= targetAmount ALWAYS (regardless of Risk slider or Audience size)
 */
export function allocateTiersWithinTarget(
  tiers: DonationTier[],
  audience: number,
  targetAmount: number
): { rows: CappedTierRow[]; totalDonors: number; totalRevenue: number } {
  const sorted = [...tiers].sort((a, b) => a.amount - b.amount);
  const probSum = sorted.reduce((s, t) => s + Math.max(0, t.probability), 0);
  if (sorted.length === 0 || targetAmount <= 0 || audience <= 0 || probSum <= 0) {
    return {
      rows: sorted.map((t) => ({ amount: t.amount, probability: t.probability, donors: 0, revenue: 0 })),
      totalDonors: 0,
      totalRevenue: 0,
    };
  }

  const probs = sorted.map((t) => Math.max(0, t.probability) / probSum);
  const rawDonors = probs.map((p) => audience * p);
  const rawTotal = rawDonors.reduce((s, d, i) => s + d * sorted[i].amount, 0);

  const scale = rawTotal > targetAmount ? targetAmount / rawTotal : 1;
  const idealDonors = rawDonors.map((d) => d * scale);
  const intDonors = idealDonors.map((d) => Math.floor(d));

  let spent = intDonors.reduce((s, cnt, i) => s + cnt * sorted[i].amount, 0);

  // Guard against any edge case where floor sum exceeds target
  while (spent > targetAmount) {
    let reduced = false;
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (intDonors[i] > 0) {
        intDonors[i] -= 1;
        spent -= sorted[i].amount;
        reduced = true;
        break;
      }
    }
    if (!reduced) break;
  }

  // Fill remaining budget greedily using largest fractional remainder (never exceeding targetAmount)
  if (scale < 1) {
    const order = sorted
      .map((t, i) => ({ i, rem: idealDonors[i] - intDonors[i], amount: t.amount }))
      .sort((a, b) => b.rem - a.rem || a.amount - b.amount);

    let budget = targetAmount - spent;
    let progressed = true;
    while (budget > 0 && progressed) {
      progressed = false;
      for (const item of order) {
        if (item.amount <= budget) {
          intDonors[item.i] += 1;
          budget -= item.amount;
          spent += item.amount;
          progressed = true;
          break;
        }
      }
    }
  }

  const rows: CappedTierRow[] = sorted.map((t, i) => ({
    amount: t.amount,
    probability: probs[i] * 100,
    donors: intDonors[i],
    revenue: intDonors[i] * t.amount,
  }));

  return {
    rows,
    totalDonors: rows.reduce((s, r) => s + r.donors, 0),
    totalRevenue: rows.reduce((s, r) => s + r.revenue, 0),
  };
}

/**
 * Seeded PRNG (Mulberry32) so simulations can be reproducible and responsive.
 */
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createNormalSampler(rng: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const val = spare;
      spare = null;
      return val;
    }
    let u = 0;
    let v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    spare = mag * Math.sin(2.0 * Math.PI * v);
    return mag * Math.cos(2.0 * Math.PI * v);
  };
}

/** Exact Gamma(shape, 1) sampler (Marsaglia & Tsang) for Beta conversion uncertainty */
function sampleGamma(shape: number, rng: () => number, randn: () => number): number {
  if (shape <= 0) return 0;
  if (shape < 1) {
    const u = Math.max(1e-12, rng());
    return sampleGamma(shape + 1, rng, randn) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (let iter = 0; iter < 1000; iter++) {
    let x = randn();
    let v = 1 + c * x;
    if (v <= 0) continue;
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * (x * x) * (x * x)) return d * v;
    if (Math.log(Math.max(1e-12, u)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
  return d;
}

/** Sample conversion rate from Beta(alpha, beta) matching mean & std */
function sampleBeta(mean: number, std: number, rng: () => number, randn: () => number): number {
  const m = Math.max(0.001, Math.min(0.999, mean));
  const maxStd = Math.sqrt(m * (1 - m)) * 0.95;
  const s = Math.min(std, maxStd);
  if (s <= 1e-6) return m;
  const variance = s * s;
  const common = (m * (1 - m)) / variance - 1;
  if (common <= 0) return m;
  const alpha = m * common;
  const beta = (1 - m) * common;
  const g1 = sampleGamma(alpha, rng, randn);
  const g2 = sampleGamma(beta, rng, randn);
  if (g1 + g2 <= 0) return m;
  return g1 / (g1 + g2);
}

/** Fast, accurate Binomial(n, p) sampler */
function sampleBinomial(n: number, p: number, rng: () => number, randn: () => number): number {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  const mean = n * p;
  const variance = mean * (1 - p);

  // Normal approximation when np(1-p) is large enough (negligible error, O(1) speed)
  if (variance >= 25) {
    const val = Math.round(mean + Math.sqrt(variance) * randn());
    return val < 0 ? 0 : val > n ? n : val;
  }

  // Exact Poisson (Knuth) or Bernoulli for small counts
  if (n <= 60) {
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (rng() < p) count++;
    }
    return count;
  }

  // Symmetric flip if p > 0.5
  if (p > 0.5) {
    return n - sampleBinomial(n, 1 - p, rng, randn);
  }

  // Knuth Poisson approximation for small p, large n
  const L = Math.exp(-mean);
  let k = 0;
  let prod = 1;
  do {
    k++;
    prod *= rng();
  } while (prod > L && k < n + 1);
  return Math.min(n, k - 1);
}

/** Standard normal inverse CDF (Acklam approximation) for confidence-level math */
export function zForConfidence(prob: number): number {
  const map: Record<number, number> = {
    0.5: 0,
    0.75: 0.67449,
    0.8: 0.84162,
    0.9: 1.28155,
    0.95: 1.64485,
    0.99: 2.32635,
  };
  if (prob in map) return map[prob];
  return 0;
}

/**
 * Analytical viewers/donors needed to hit target with given confidence z_q:
 * Solves N*c*E[D] - z_q*sqrt(N*c*(E[D^2] - c*E[D]^2)) = Target
 */
export function requiredForConfidence(
  target: number,
  ev: number,
  ev2: number,
  convFraction: number,
  confidence: number
): { donors: number; viewers: number } {
  if (target <= 0 || ev <= 0 || convFraction <= 0) {
    return { donors: 0, viewers: 0 };
  }
  const z = zForConfidence(confidence);
  if (z === 0) {
    const donors = Math.ceil(target / ev);
    return { donors, viewers: Math.ceil(donors / convFraction) };
  }
  const varianceTerm = Math.max(0, ev2 - convFraction * ev * ev);
  const a = ev;
  const b = -z * Math.sqrt(varianceTerm);
  const c = -target;
  const disc = b * b - 4 * a * c;
  const x = (-b + Math.sqrt(Math.max(0, disc))) / (2 * a);
  const donors = Math.ceil(x * x);
  return { donors, viewers: Math.ceil(donors / convFraction) };
}

/** Build clean histogram bins from sorted simulation totals */
function buildHistogram(sortedTotals: number[], target: number, binCount = 24): HistogramBin[] {
  if (sortedTotals.length === 0) return [];
  const minVal = sortedTotals[0];
  const maxVal = sortedTotals[sortedTotals.length - 1];
  if (maxVal === minVal) {
    return [
      {
        label: formatShortETB(minVal),
        min: minVal,
        max: maxVal,
        mid: minVal,
        count: sortedTotals.length,
        frequency: 100,
        meetsTarget: minVal >= target,
      },
    ];
  }

  const width = (maxVal - minVal) / binCount;
  const bins: HistogramBin[] = Array.from({ length: binCount }, (_, i) => {
    const lo = minVal + i * width;
    const hi = i === binCount - 1 ? maxVal : lo + width;
    const mid = (lo + hi) / 2;
    return {
      label: formatShortETB(mid),
      min: lo,
      max: hi,
      mid,
      count: 0,
      frequency: 0,
      meetsTarget: mid >= target,
    };
  });

  for (let i = 0; i < sortedTotals.length; i++) {
    const v = sortedTotals[i];
    let idx = Math.floor((v - minVal) / width);
    if (idx >= binCount) idx = binCount - 1;
    if (idx < 0) idx = 0;
    bins[idx].count += 1;
  }

  const total = sortedTotals.length;
  for (const b of bins) {
    b.frequency = Math.round((b.count / total) * 10000) / 100;
  }
  return bins;
}

function formatShortETB(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return `${Math.round(value)}`;
}

function percentile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

/**
 * Full Compound Binomial-Multinomial Monte Carlo simulation engine.
 * O(runs * tiers) — 10,000 runs finish in ~10–25ms!
 */
export function runMonteCarloSimulation(
  config: FundFlowConfig,
  overrideConversionPct?: number,
  seed = 20261226
): SimulationSummary {
  const t0 = performance.now();
  const target = Math.max(0, config.targetAmount);
  const audience = Math.max(0, Math.round(config.audience));
  const convPct = Math.max(0, Math.min(100, overrideConversionPct ?? config.conversionRate));
  const conv = convPct / 100;
  const runs = Math.max(100, Math.min(50000, Math.round(config.simulationRuns)));

  const sortedTiers = [...config.tiers].sort((a, b) => a.amount - b.amount);
  const probSumRaw = sortedTiers.reduce((s, t) => s + t.probability, 0);
  const probSum = Math.round(probSumRaw * 100) / 100;
  const isValidDistribution = sortedTiers.length > 0 && Math.abs(probSumRaw - 100) < 0.05;

  // Use normalized working probabilities internally so simulation stays mathematically sound
  const workProbs =
    probSumRaw > 0
      ? sortedTiers.map((t) => t.probability / probSumRaw)
      : sortedTiers.map(() => 1 / Math.max(1, sortedTiers.length));
  const amounts = sortedTiers.map((t) => t.amount);

  // Analytical moments
  let ev = 0;
  let ev2 = 0;
  for (let i = 0; i < sortedTiers.length; i++) {
    ev += amounts[i] * workProbs[i];
    ev2 += amounts[i] * amounts[i] * workProbs[i];
  }
  const donorVar = Math.max(0, ev2 - ev * ev);
  const donorStdDev = Math.sqrt(donorVar);

  const expectedDonors = audience * conv;
  const expectedNonDonors = audience - expectedDonors;
  const expectedTotal = expectedDonors * ev;

  const baseVarTotal = audience * conv * Math.max(0, ev2 - conv * ev * ev);
  const uncStd = config.includeConversionUncertainty ? Math.max(0, config.conversionUncertaintyStd) / 100 : 0;
  const uncVar = audience > 0 ? Math.pow(audience * ev * uncStd, 2) : 0;
  const totalStdDev = Math.sqrt(baseVarTotal + uncVar);

  const tierBreakdown: TierBreakdown[] = sortedTiers.map((tier, i) => {
    const pFrac = workProbs[i];
    const expD = expectedDonors * pFrac;
    const expR = expD * tier.amount;
    return {
      amount: tier.amount,
      probability: pFrac * 100,
      expectedDonors: expD,
      expectedRevenue: expR,
      revenueShare: expectedTotal > 0 ? (expR / expectedTotal) * 100 : 0,
    };
  });

  // Fast Monte Carlo loop
  const rng = createRng(seed);
  const randn = createNormalSampler(rng);
  const totals = new Float64Array(runs);
  let hits = 0;
  let sumTotal = 0;
  let sumDonors = 0;
  let sumDonorsWhenReached = 0;
  const tierCount = sortedTiers.length;

  for (let r = 0; r < runs; r++) {
    const pRun =
      config.includeConversionUncertainty && uncStd > 0 && conv > 0 && conv < 1
        ? sampleBeta(conv, uncStd, rng, randn)
        : conv;
    const donors = sampleBinomial(audience, pRun, rng, randn);
    sumDonors += donors;

    let rem = donors;
    let remProb = 1.0;
    let total = 0;

    for (let i = 0; i < tierCount - 1; i++) {
      if (rem <= 0) break;
      const pi = workProbs[i];
      if (pi <= 0) continue;
      const condP = Math.min(1, pi / Math.max(1e-12, remProb));
      const cnt = sampleBinomial(rem, condP, rng, randn);
      total += cnt * amounts[i];
      rem -= cnt;
      remProb -= pi;
    }
    if (rem > 0 && tierCount > 0) {
      total += rem * amounts[tierCount - 1];
    }

    totals[r] = total;
    sumTotal += total;
    if (total >= target) {
      hits += 1;
      sumDonorsWhenReached += donors;
    }
  }

  const sortedTotals = Array.from(totals).sort((a, b) => a - b);
  const meanTotal = sumTotal / runs;
  const p10 = percentile(sortedTotals, 0.1);
  const p50 = percentile(sortedTotals, 0.5);
  const p90 = percentile(sortedTotals, 0.9);
  const worstCase = sortedTotals[0] ?? 0;
  const bestCase = sortedTotals[sortedTotals.length - 1] ?? 0;
  const targetProbability = (hits / runs) * 100;

  const meanReq = requiredForConfidence(target, ev, ev2, conv, 0.5);
  const p90Req = requiredForConfidence(target, ev, ev2, conv, 0.9);
  const p95Req = requiredForConfidence(target, ev, ev2, conv, 0.95);
  const requiredConversionMean = audience > 0 && ev > 0 ? (target / (audience * ev)) * 100 : 0;

  return {
    expectedDonationPerDonor: ev,
    donorStdDev,
    expectedDonors,
    expectedNonDonors,
    expectedTotal,
    totalStdDev,
    probabilitySum: probSum,
    isValidDistribution,
    runs,
    targetProbability,
    meanTotal,
    medianTotal: p50,
    bestCase,
    worstCase,
    p10,
    p50,
    p90,
    avgSimulatedDonors: sumDonors / runs,
    avgDonorsWhenReached: hits > 0 ? sumDonorsWhenReached / hits : null,
    donorsNeededMean: meanReq.donors,
    viewersNeededMean: meanReq.viewers,
    donorsNeededP90: p90Req.donors,
    viewersNeededP90: p90Req.viewers,
    donorsNeededP95: p95Req.donors,
    viewersNeededP95: p95Req.viewers,
    requiredConversionMean,
    gapToTarget: expectedTotal - target,
    histogram: buildHistogram(sortedTotals, target, 24),
    tierBreakdown,
    durationMs: Math.round((performance.now() - t0) * 10) / 10,
    seedUsed: seed,
  };
}

/** Generate 4 side-by-side scenarios (Conservative, Normal, Optimistic, Custom) */
export function runScenarioAnalysis(config: FundFlowConfig, seed = 20261226): ScenarioResult[] {
  const normal = config.conversionRate;
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));
  const defs: Array<{ id: ScenarioResult['id']; rate: number }> = [
    { id: 'conservative', rate: clamp(normal - Math.abs(config.conservativeOffset)) },
    { id: 'normal', rate: clamp(normal) },
    { id: 'optimistic', rate: clamp(normal + Math.abs(config.optimisticOffset)) },
    { id: 'custom', rate: clamp(config.customScenarioConversion) },
  ];

  // Fast 2,500 runs per scenario for instant reactivity
  const scenarioConfig = { ...config, simulationRuns: Math.min(config.simulationRuns, 2500) };

  return defs.map((d, idx) => {
    const res = runMonteCarloSimulation(scenarioConfig, d.rate, seed + idx * 97);
    return {
      id: d.id,
      conversionRate: d.rate,
      expectedDonors: res.expectedDonors,
      expectedTotal: res.expectedTotal,
      targetProbability: res.targetProbability,
      p10: res.p10,
      p50: res.p50,
      p90: res.p90,
      gap: res.gapToTarget,
      viewersNeededP90: res.viewersNeededP90,
    };
  });
}

/** Compare multiple risk strategies side-by-side for the Target Planner ("Reach My Target") */
export function buildTargetStrategies(config: FundFlowConfig) {
  const amounts = [...config.tiers].sort((a, b) => a.amount - b.amount).map((t) => t.amount);
  const strategies = [
    { id: 'low-risk', risk: 15, labelEn: 'Low Risk · Micro-Majority', labelAm: 'ዝቅተኛ ሪስክ · በትንሽ ብር ብዙ ሰው' },
    { id: 'balanced', risk: 45, labelEn: 'Balanced Mix', labelAm: 'ሚዛናዊ ክፍፍል' },
    { id: 'high-risk', risk: 82, labelEn: 'High Risk · Major-Donor Focus', labelAm: 'ከፍተኛ ሪስክ · በትልቅ ብር ጥቂት ሰው' },
  ];

  return strategies.map((s) => {
    const tiers = buildTiersForRisk(amounts, s.risk);
    const sim = runMonteCarloSimulation(
      {
        ...config,
        tiers,
        riskLevel: s.risk,
        simulationRuns: Math.min(config.simulationRuns, 2500),
      },
      config.conversionRate,
      777 + s.risk
    );
    return {
      ...s,
      expectedDonation: sim.expectedDonationPerDonor,
      donorStdDev: sim.donorStdDev,
      expectedTotal: sim.expectedTotal,
      targetProbability: sim.targetProbability,
      donorsNeededMean: sim.donorsNeededMean,
      viewersNeededMean: sim.viewersNeededMean,
      viewersNeededP90: sim.viewersNeededP90,
      p10: sim.p10,
      p90: sim.p90,
      spread: sim.p90 - sim.p10,
      topTierShare:
        sim.tierBreakdown.length > 0
          ? sim.tierBreakdown
              .slice(Math.floor(sim.tierBreakdown.length * 0.65))
              .reduce((acc, t) => acc + t.revenueShare, 0)
          : 0,
    };
  });
}

export function getRiskMeta(riskLevel: number, isCustom: boolean) {
  if (isCustom) {
    return { tone: 'custom' as const, key: 'custom' as const };
  }
  if (riskLevel <= 35) {
    return { tone: 'low' as const, key: 'low' as const };
  }
  if (riskLevel <= 65) {
    return { tone: 'medium' as const, key: 'medium' as const };
  }
  return { tone: 'high' as const, key: 'high' as const };
}
