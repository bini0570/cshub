import type {
  FundFlowConfig,
  Language,
  ProbabilityPreset,
  SavedSimulation,
  ThemePreference,
} from '../types';
import {
  buildTiersForRisk,
  generateTierAmounts,
  MAX_DONATION,
  MAX_TIERS,
  MIN_DONATION,
} from './math';

const KEYS = {
  config: 'fundflow-active-config-v1',
  saved: 'fundflow-saved-simulations-v1',
  presets: 'fundflow-prob-presets-v1',
  theme: 'fundflow-color-scheme',
  lang: 'fundflow-lang',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode blocks
  }
}

export function loadActiveConfig(): FundFlowConfig | null {
  const cfg = safeRead<FundFlowConfig | null>(KEYS.config, null);
  if (!cfg || !cfg.tiers || cfg.tiers.length === 0 || cfg.targetAmount <= 0 || cfg.audience <= 0) {
    return null;
  }
  const min = Math.max(MIN_DONATION, Math.min(MAX_DONATION, Math.round(cfg.minDonation || MIN_DONATION)));
  const max = Math.max(min, Math.min(MAX_DONATION, Math.round(cfg.maxDonation || MAX_DONATION)));
  const needsMigration =
    cfg.minDonation < MIN_DONATION ||
    cfg.maxDonation > MAX_DONATION ||
    cfg.tiers.length > MAX_TIERS ||
    cfg.tiers.some((t) => t.amount < MIN_DONATION || t.amount > MAX_DONATION);

  if (needsMigration) {
    const amounts = generateTierAmounts(min, max, 'smart-50-100');
    const migrated: FundFlowConfig = {
      ...cfg,
      minDonation: min,
      maxDonation: max,
      conversionRate: 100,
      isCustomDistribution: false,
      tiers: buildTiersForRisk(amounts, cfg.riskLevel ?? 25),
    };
    safeWrite(KEYS.config, migrated);
    return migrated;
  }
  return cfg;
}

export function saveActiveConfig(config: FundFlowConfig): void {
  safeWrite(KEYS.config, config);
}

export function clearActiveConfig(): void {
  try {
    localStorage.removeItem(KEYS.config);
  } catch {
    // ignore
  }
}

export function loadSavedSimulations(): SavedSimulation[] {
  return safeRead<SavedSimulation[]>(KEYS.saved, []);
}

export function saveSimulationsList(list: SavedSimulation[]): void {
  safeWrite(KEYS.saved, list);
}

export function loadPresets(): ProbabilityPreset[] {
  return safeRead<ProbabilityPreset[]>(KEYS.presets, []);
}

export function savePresetsList(list: ProbabilityPreset[]): void {
  safeWrite(KEYS.presets, list);
}

export function loadTheme(): ThemePreference {
  try {
    const val = localStorage.getItem(KEYS.theme);
    if (val === 'dark' || val === 'light') return val;
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(pref: ThemePreference): void {
  try {
    if (pref === 'system') {
      localStorage.removeItem(KEYS.theme);
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', 'light dark');
    } else {
      localStorage.setItem(KEYS.theme, pref);
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', pref);
    }
  } catch {
    // ignore
  }
}

export function loadLanguage(): Language {
  try {
    const val = localStorage.getItem(KEYS.lang);
    return val === 'am' ? 'am' : 'en';
  } catch {
    return 'en';
  }
}

export function saveLanguage(lang: Language): void {
  try {
    localStorage.setItem(KEYS.lang, lang);
  } catch {
    // ignore
  }
}

export function clearAllFundFlowData(): void {
  try {
    localStorage.removeItem(KEYS.config);
    localStorage.removeItem(KEYS.saved);
    localStorage.removeItem(KEYS.presets);
  } catch {
    // ignore
  }
}
