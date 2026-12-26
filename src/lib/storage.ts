import type { CampaignConfig, Language, ThemePreference, VerifiedDonation } from '../types';

const KEYS = {
  campaign: 'fundflow-campaign-v2',
  donations: 'fundflow-verified-donations-v1',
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
    // ignore storage quota errors
  }
}

export function loadLocalCampaign(): CampaignConfig | null {
  const cfg = safeRead<CampaignConfig | null>(KEYS.campaign, null);
  if (!cfg || !cfg.targetAmount || cfg.targetAmount <= 0 || !Array.isArray(cfg.accounts) || cfg.accounts.length === 0) {
    return null;
  }
  return cfg;
}

export function saveLocalCampaign(campaign: CampaignConfig): void {
  safeWrite(KEYS.campaign, campaign);
}

export function loadLocalDonations(): VerifiedDonation[] {
  const list = safeRead<VerifiedDonation[]>(KEYS.donations, []);
  return Array.isArray(list) ? list : [];
}

export function saveLocalDonations(list: VerifiedDonation[]): void {
  safeWrite(KEYS.donations, list);
}

export function loadTheme(): ThemePreference {
  try {
    const val = localStorage.getItem(KEYS.theme);
    return val === 'light' ? 'light' : 'dark';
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
    return localStorage.getItem(KEYS.lang) === 'am' ? 'am' : 'en';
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
