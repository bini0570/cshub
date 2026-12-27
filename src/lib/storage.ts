import type { CampaignConfig, Language, ThemePreference, TierGroup } from '../types';

const KEYS = {
  campaign: 'fundflow-campaign-v2',
  tierSnapshot: 'fundflow-tier-snapshot-v1',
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

const SAFE_PHOTO_RE = /^data:image\/(?:webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/;

export function loadLocalCampaign(): CampaignConfig | null {
  const cfg = safeRead<CampaignConfig | null>(KEYS.campaign, null);
  if (!cfg || !cfg.targetAmount || cfg.targetAmount <= 0 || !Array.isArray(cfg.accounts) || cfg.accounts.length === 0) {
    return null;
  }
  const photoUrl =
    typeof cfg.photoUrl === 'string' && cfg.photoUrl.length <= 120_000 && SAFE_PHOTO_RE.test(cfg.photoUrl)
      ? cfg.photoUrl
      : null;
  return { ...cfg, photoUrl };
}

export function saveLocalCampaign(campaign: CampaignConfig): void {
  safeWrite(KEYS.campaign, campaign);
}

export interface LocalTierSnapshot {
  total: number;
  tierGroups: TierGroup[];
}

export function loadLocalTierSnapshot(): LocalTierSnapshot {
  const snap = safeRead<Partial<LocalTierSnapshot> | null>(KEYS.tierSnapshot, null);
  if (!snap || typeof snap !== 'object') {
    return { total: 0, tierGroups: [] };
  }
  return {
    total: Number.isFinite(Number(snap.total)) ? Number(snap.total) : 0,
    tierGroups: Array.isArray(snap.tierGroups) ? snap.tierGroups : [],
  };
}

export function saveLocalTierSnapshot(total: number, tierGroups: TierGroup[]): void {
  safeWrite(KEYS.tierSnapshot, { total, tierGroups });
}

export function loadTheme(): ThemePreference {
  try {
    const val = localStorage.getItem(KEYS.theme);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(pref: ThemePreference): void {
  try {
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (pref === 'system') {
      localStorage.removeItem(KEYS.theme);
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', 'light dark');
      if (themeColorMeta) themeColorMeta.setAttribute('content', '#0b6649');
    } else {
      localStorage.setItem(KEYS.theme, pref);
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute('content', pref);
      if (themeColorMeta) {
        themeColorMeta.setAttribute('content', pref === 'dark' ? '#07120e' : '#0b6649');
      }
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
