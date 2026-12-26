export type Language = 'en' | 'am';
export type ThemePreference = 'system' | 'dark' | 'light';
export type IntervalMode = 'smart-50-100' | 'step-50' | 'step-100' | 'step-250' | 'step-500';
export type NavPage =
  | 'overview'
  | 'simulator'
  | 'probability'
  | 'planner'
  | 'scenarios'
  | 'reports'
  | 'settings';

export interface DonationTier {
  id: string;
  amount: number;
  probability: number; // Percentage 0..100
}

export interface FundFlowConfig {
  campaignName: string;
  currency: string;
  targetAmount: number;
  audience: number;
  minDonation: number;
  maxDonation: number;
  conversionRate: number; // Percentage 0..100
  simulationRuns: number;
  riskLevel: number; // 0 (low risk: many small donors) .. 100 (high risk: fewer big donors)
  isCustomDistribution: boolean;
  intervalMode: IntervalMode;
  includeConversionUncertainty: boolean;
  conversionUncertaintyStd: number; // e.g. 5 (%)
  tiers: DonationTier[];
  conservativeOffset: number; // relative offset e.g. -15 (%)
  optimisticOffset: number; // relative offset e.g. +15 (%)
  customScenarioConversion: number; // %
}

export interface TierBreakdown {
  amount: number;
  probability: number; // 0..100
  expectedDonors: number;
  expectedRevenue: number;
  revenueShare: number; // 0..100
}

export interface HistogramBin {
  label: string;
  min: number;
  max: number;
  mid: number;
  count: number;
  frequency: number; // 0..100
  meetsTarget: boolean;
}

export interface SimulationSummary {
  expectedDonationPerDonor: number;
  donorStdDev: number;
  expectedDonors: number;
  expectedNonDonors: number;
  expectedTotal: number;
  totalStdDev: number;
  probabilitySum: number;
  isValidDistribution: boolean;
  // Monte Carlo outputs
  runs: number;
  targetProbability: number; // 0..100
  meanTotal: number;
  medianTotal: number;
  bestCase: number;
  worstCase: number;
  p10: number;
  p50: number;
  p90: number;
  avgSimulatedDonors: number;
  avgDonorsWhenReached: number | null;
  donorsNeededMean: number;
  viewersNeededMean: number;
  donorsNeededP90: number;
  viewersNeededP90: number;
  donorsNeededP95: number;
  viewersNeededP95: number;
  requiredConversionMean: number; // %
  gapToTarget: number; // expectedTotal - targetAmount
  histogram: HistogramBin[];
  tierBreakdown: TierBreakdown[];
  durationMs: number;
  seedUsed: number;
}

export interface ScenarioResult {
  id: 'conservative' | 'normal' | 'optimistic' | 'custom';
  conversionRate: number;
  expectedDonors: number;
  expectedTotal: number;
  targetProbability: number;
  p10: number;
  p50: number;
  p90: number;
  gap: number;
  viewersNeededP90: number;
}

export interface SavedSimulation {
  id: string;
  name: string;
  createdAt: string;
  config: FundFlowConfig;
  summary: Pick<
    SimulationSummary,
    | 'expectedDonationPerDonor'
    | 'expectedDonors'
    | 'expectedTotal'
    | 'targetProbability'
    | 'meanTotal'
    | 'medianTotal'
    | 'p10'
    | 'p90'
    | 'bestCase'
    | 'worstCase'
    | 'viewersNeededP90'
  >;
}

export interface ProbabilityPreset {
  id: string;
  name: string;
  createdAt: string;
  tiers: DonationTier[];
  riskLevel: number;
}
