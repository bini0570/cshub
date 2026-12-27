import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  MonitorDown,
  Moon,
  Plus,
  Settings,
  Sun,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  BankAccount,
  CampaignConfig,
  Language,
  ThemePreference,
  TierGroup,
} from './types';
import {
  buildLiveTierRows,
  getTierKeyForAmount,
  MAX_DONATION,
  MIN_DONATION,
} from './lib/tiers';
import { formatNumber } from './lib/format';
import { compressRecipientPhoto } from './lib/photo';
import { resolveBank, type EthiopianBank } from './lib/banks';
import {
  loadLanguage,
  loadLocalCampaign,
  loadLocalTierSnapshot,
  loadTheme,
  saveLanguage,
  saveLocalCampaign,
  saveLocalTierSnapshot,
  saveTheme,
} from './lib/storage';
import { useInstallPrompt } from './lib/useInstallPrompt';
import { useAppUpdate } from './lib/useAppUpdate';
import { UpdateModal } from './components/UpdateModal';
import { DonationPanel } from './components/DonationPanel';
import { BankSelect } from './components/BankSelect';
import { t } from './i18n';

interface AccountSlot extends BankAccount {
  id: string;
}

let nextSlotCounter = 1;
function makeSlot(acc?: Partial<BankAccount>): AccountSlot {
  const matched = resolveBank(acc?.bankId, acc?.bankName);
  return {
    id: `slot-${nextSlotCounter++}`,
    bankId: acc?.bankId ?? matched?.id ?? '',
    bankName: acc?.bankName ?? matched?.name ?? '',
    accountName: acc?.accountName ?? '',
    accountNumber: acc?.accountNumber ?? '',
  };
}

export function App() {
  const [lang, setLang] = useState<Language>(() => loadLanguage());
  const [theme, setTheme] = useState<ThemePreference>(() => loadTheme());
  const [loading, setLoading] = useState(true);
  const [useServer, setUseServer] = useState(false);

  const [campaign, setCampaign] = useState<CampaignConfig | null>(null);
  const [editingSetup, setEditingSetup] = useState(false);

  // Live verified aggregate state
  const [collected, setCollected] = useState(0);
  const [tierGroups, setTierGroups] = useState<TierGroup[]>([]);
  const [pulseKey, setPulseKey] = useState(0);
  const [lastAddedAmount, setLastAddedAmount] = useState<number | null>(null);
  const [highlightedTier, setHighlightedTier] = useState<string | null>(null);
  const pendingCelebrationRef = useRef<{ amount: number; tierKey: string } | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  // Setup form state (Target + Recipient Photo + Top 10 Bank Dropdown Accounts)
  const [targetStr, setTargetStr] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<AccountSlot[]>(() => [makeSlot()]);
  const [savingSetup, setSavingSetup] = useState(false);
  const [setupError, setSetupError] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const dict = t(lang);
  const { canInstall, showIosHint, dismissIosHint, triggerInstall } = useInstallPrompt();
  const { updateAvailable, isUpdating, progress, error: updateError, applyUpdate } = useAppUpdate();

  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveLanguage(lang);
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Initial load from Cloudflare D1 API (falls back seamlessly to localStorage when offline/unbound)
  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      let serverReachable = false;
      try {
        const [campRes, donRes] = await Promise.all([
          fetch('/api/campaign', { cache: 'no-store' }),
          fetch('/api/donations', { cache: 'no-store' }),
        ]);

        if (campRes.ok && donRes.ok) {
          serverReachable = true;
          const campData = (await campRes.json()) as {
            campaign?: {
              targetAmount: number;
              minDonation: number;
              maxDonation: number;
              accounts: BankAccount[];
              photoUrl?: string | null;
            } | null;
          };
          const donData = (await donRes.json()) as {
            total?: number;
            tierGroups?: TierGroup[];
          };

          if (!active) return;
          setUseServer(true);

          if (
            campData.campaign &&
            campData.campaign.targetAmount > 0 &&
            campData.campaign.accounts?.length > 0
          ) {
            const loaded: CampaignConfig = {
              targetAmount: campData.campaign.targetAmount,
              minDonation: MIN_DONATION,
              maxDonation: MAX_DONATION,
              accounts: campData.campaign.accounts.slice(0, 3),
              photoUrl: campData.campaign.photoUrl ?? null,
              currency: 'ETB',
            };
            setCampaign(loaded);
            saveLocalCampaign(loaded);
          }

          const groups = Array.isArray(donData.tierGroups) ? donData.tierGroups : [];
          const total = Number(donData.total ?? 0);
          setTierGroups(groups);
          setCollected(total);
          saveLocalTierSnapshot(total, groups);
        }
      } catch {
        // Fallback below
      }

      if (!serverReachable && active) {
        const localCamp = loadLocalCampaign();
        if (localCamp) setCampaign(localCamp);
        const snap = loadLocalTierSnapshot();
        setTierGroups(snap.tierGroups);
        setCollected(snap.total);
      }

      if (active) setLoading(false);
    };

    void loadAll();
    return () => {
      active = false;
    };
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const liveTiers = useMemo(() => buildLiveTierRows(tierGroups), [tierGroups]);
  const maxRevenue = useMemo(
    () => Math.max(1, ...liveTiers.rows.map((r) => r.revenue)),
    [liveTiers]
  );

  const targetPreviewNum = Number(targetStr);
  const showTargetPreview =
    targetStr.trim().length >= 4 && Number.isFinite(targetPreviewNum) && targetPreviewNum > 0;

  const openSetup = () => {
    if (campaign) {
      setTargetStr(String(campaign.targetAmount));
      setPhotoUrl(campaign.photoUrl ?? null);
      setAccounts(
        campaign.accounts.length > 0
          ? campaign.accounts.slice(0, 3).map((a) => makeSlot(a))
          : [makeSlot()]
      );
    } else {
      setTargetStr('');
      setPhotoUrl(null);
      setAccounts([makeSlot()]);
    }
    pendingCelebrationRef.current = null;
    setPulseKey(0);
    setLastAddedAmount(null);
    setHighlightedTier(null);
    setSetupError('');
    setEditingSetup(true);
  };

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressRecipientPhoto(file);
    if (compressed) {
      setPhotoUrl(compressed);
      if (setupError === dict.photoErr) setSetupError('');
    } else {
      setSetupError(dict.photoErr);
    }
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const selectBankForSlot = (id: string, bank: EthiopianBank) => {
    setAccounts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, bankId: bank.id, bankName: bank.name } : a))
    );
    if (setupError) setSetupError('');
  };

  const updateAccountField = (id: string, field: 'accountName' | 'accountNumber', value: string) => {
    setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, [field]: value } : a)));
    if (setupError) setSetupError('');
  };

  const addAccountSlot = () => {
    setAccounts((prev) => (prev.length >= 3 ? prev : [...prev, makeSlot()]));
  };

  const removeAccountSlot = (id: string) => {
    setAccounts((prev) => (prev.length <= 1 ? prev : prev.filter((a) => a.id !== id)));
  };

  const handleSaveSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    const target = Math.round(Number(targetStr));
    if (!targetStr || !Number.isFinite(target) || target <= 0) {
      setSetupError(dict.targetErr);
      return;
    }

    const cleanedAccounts: BankAccount[] = accounts
      .slice(0, 3)
      .map((a) => ({
        bankId: a.bankId?.trim() || undefined,
        bankName: a.bankName.trim(),
        accountName: a.accountName.trim(),
        accountNumber: a.accountNumber.trim(),
      }))
      .filter(
        (a) =>
          a.bankName.length >= 2 &&
          a.accountName.length >= 3 &&
          a.accountNumber.replace(/\D/g, '').length >= 4
      );

    if (cleanedAccounts.length === 0) {
      setSetupError(dict.accountErr);
      return;
    }

    const nextCampaign: CampaignConfig = {
      targetAmount: target,
      minDonation: MIN_DONATION,
      maxDonation: MAX_DONATION,
      accounts: cleanedAccounts,
      photoUrl,
      currency: 'ETB',
    };

    setSavingSetup(true);
    try {
      const res = await fetch('/api/campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextCampaign),
      });

      if (res.ok) {
        const data = (await res.json()) as { campaign?: CampaignConfig };
        const saved: CampaignConfig = data.campaign
          ? { ...data.campaign, currency: 'ETB' }
          : nextCampaign;
        setUseServer(true);
        setCampaign(saved);
        saveLocalCampaign(saved);
        setEditingSetup(false);
        return;
      }

      if (res.status === 503 && !useServer) {
        setCampaign(nextCampaign);
        saveLocalCampaign(nextCampaign);
        setEditingSetup(false);
        return;
      }

      setSetupError(dict.saveErr);
    } catch {
      if (useServer) {
        setSetupError(dict.connErr);
        return;
      }
      setCampaign(nextCampaign);
      saveLocalCampaign(nextCampaign);
      setEditingSetup(false);
    } finally {
      setSavingSetup(false);
    }
  };

  const handleSubmitDonation = async (
    entry: {
      rawText: string;
      source: 'sms' | 'image' | 'pdf';
      fileHash?: string;
    },
    signal?: AbortSignal
  ): Promise<
    | { ok: true; amount: number; provider: string }
    | { ok: false; kind: 'wrong' | 'conn' }
  > => {
    try {
      const res = await fetch('/api/donations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
        signal,
      });

      if (!res.ok) {
        return { ok: false, kind: res.status >= 500 ? 'conn' : 'wrong' };
      }

      const data = (await res.json()) as {
        ok?: boolean;
        verified?: boolean;
        amount?: number;
        provider?: string;
        total?: number;
        tierGroups?: TierGroup[];
      };

      if (!data.ok || !data.verified || !data.amount) {
        return { ok: false, kind: 'wrong' };
      }

      const verifiedAmount = Number(data.amount);
      const groups = Array.isArray(data.tierGroups) ? data.tierGroups : [];
      const total = Number(data.total ?? 0);

      setUseServer(true);
      setCollected(total);
      setTierGroups(groups);
      saveLocalTierSnapshot(total, groups);
      pendingCelebrationRef.current = {
        amount: verifiedAmount,
        tierKey: getTierKeyForAmount(verifiedAmount),
      };

      return {
        ok: true,
        amount: verifiedAmount,
        provider: String(data.provider ?? ''),
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      return { ok: false, kind: 'conn' };
    }
  };

  const handleCelebrate = () => {
    const pending = pendingCelebrationRef.current;
    if (!pending) return;
    pendingCelebrationRef.current = null;
    setLastAddedAmount(pending.amount);
    setPulseKey((k) => k + 1);
    setHighlightedTier(pending.tierKey);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedTier(null);
    }, 2400);
  };

  const renderHeaderControls = (showSetupBtn: boolean) => (
    <div className="ff-header-actions">
      {canInstall && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={triggerInstall}
          title={dict.install}
          aria-label={dict.install}
        >
          <MonitorDown size={13} />
          <span className="hide-xs">{dict.install}</span>
        </button>
      )}
      {showSetupBtn && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={openSetup}
          title={dict.setup}
          aria-label={dict.setup}
        >
          <Settings size={13} />
          <span className="hide-xs">{dict.setup}</span>
        </button>
      )}
      <div className="seg" role="group" aria-label={dict.languageLabel}>
        <button
          type="button"
          className={lang === 'en' ? 'active' : ''}
          aria-pressed={lang === 'en'}
          onClick={() => setLang('en')}
        >
          EN
        </button>
        <button
          type="button"
          className={lang === 'am' ? 'active' : ''}
          aria-pressed={lang === 'am'}
          onClick={() => setLang('am')}
        >
          አማ
        </button>
      </div>
      <button
        type="button"
        className="btn btn-icon theme-btn"
        onClick={toggleTheme}
        aria-label={dict.toggleTheme}
      >
        {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
      </button>
    </div>
  );

  // --- LOADING ---
  if (loading) {
    return (
      <div className="setup-page">
        <div className="loading-badge" role="status" aria-label={dict.loading}>
          <div className="ff-logo">
            <TrendingUp size={18} strokeWidth={2.5} />
          </div>
          <Loader2 size={20} className="spin" style={{ color: 'var(--accent-text)' }} />
        </div>
      </div>
    );
  }

  // --- COMPACT CAMPAIGN SETUP (Photo + Target + Top 10 Bank Dropdown Accounts; NO Donation Range) ---
  if (!campaign || editingSetup) {
    return (
      <>
        <div className="setup-page">
          <div className="setup-box">
            <header className="ff-header">
              <div className="ff-brand">
                <div className="ff-logo">
                  <TrendingUp size={16} strokeWidth={2.5} />
                </div>
                <h1 className="ff-brand-title">FundFlow</h1>
              </div>
              {renderHeaderControls(false)}
            </header>

            {showIosHint && (
              <button
                type="button"
                className="btn btn-sm ios-hint-pill"
                onClick={dismissIosHint}
              >
                {dict.iosInstallHint} ×
              </button>
            )}

            <main>
              <form className="setup-card" onSubmit={handleSaveSetup} noValidate>
                {/* Photo Upload + Target Row */}
                <div className="setup-top-row">
                  <div className="photo-picker-wrap">
                    <label className="photo-picker">
                      <input
                        ref={photoInputRef}
                        type="file"
                        aria-label={dict.addPhoto}
                        accept=".jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,image/*"
                        className="sr-only"
                        onChange={handlePhotoPick}
                      />
                      {photoUrl ? (
                        <img src={photoUrl} alt={dict.recipientAlt} className="photo-preview-img" />
                      ) : (
                        <span className="photo-placeholder">
                          <Camera size={20} />
                          <span>{dict.photo}</span>
                        </span>
                      )}
                    </label>
                    {photoUrl && (
                      <button
                        type="button"
                        className="photo-remove-btn"
                        aria-label={dict.removePhoto}
                        onClick={() => setPhotoUrl(null)}
                      >
                        <X size={13} strokeWidth={2.5} />
                      </button>
                    )}
                  </div>

                  <div className="field" style={{ flex: 1 }}>
                    <div className="field-label-row">
                      <label htmlFor="s-target">{dict.target}</label>
                      {showTargetPreview && (
                        <span className="target-preview mono">
                          {formatNumber(Math.round(targetPreviewNum))} ETB
                        </span>
                      )}
                    </div>
                    <div className="input-wrap">
                      <input
                        id="s-target"
                        type="number"
                        min="1"
                        inputMode="numeric"
                        className="input has-unit"
                        placeholder="0"
                        value={targetStr}
                        onChange={(e) => {
                          setTargetStr(e.target.value);
                          if (setupError) setSetupError('');
                        }}
                      />
                      <span className="unit">ETB</span>
                    </div>
                  </div>
                </div>

                {/* Bank Accounts (1 to 3) with Icon Dropdown Picker */}
                <div className="accounts-setup">
                  <div className="accounts-setup-head">
                    <span className="card-title">
                      {dict.bankAccounts} ({accounts.length}/3)
                    </span>
                    {accounts.length < 3 && (
                      <button type="button" className="btn btn-sm" onClick={addAccountSlot}>
                        <Plus size={13} />
                        <span>{dict.addAccount}</span>
                      </button>
                    )}
                  </div>

                  {accounts.map((acc, idx) => {
                    const chosenBank = resolveBank(acc.bankId, acc.bankName);
                    return (
                      <div key={acc.id} className="account-slot">
                        <div className="account-slot-head">
                          <span>
                            {dict.bankAccount} {idx + 1}
                          </span>
                          {accounts.length > 1 && (
                            <button
                              type="button"
                              className="slot-remove-btn"
                              onClick={() => removeAccountSlot(acc.id)}
                              aria-label={`${dict.removeAccount} ${idx + 1}`}
                            >
                              <Trash2 size={14} strokeWidth={2.1} aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <BankSelect
                          bankId={acc.bankId}
                          bankName={acc.bankName}
                          placeholder={dict.selectBank}
                          ariaLabel={`${dict.bankName} ${idx + 1}`}
                          onSelect={(bank) => selectBankForSlot(acc.id, bank)}
                        />

                        <div className="row-2">
                          <input
                            type="text"
                            className="input mini-input text-input"
                            placeholder={dict.accountHolder}
                            aria-label={`${dict.accountHolder} ${idx + 1}`}
                            value={acc.accountName}
                            onChange={(e) =>
                              updateAccountField(acc.id, 'accountName', e.target.value)
                            }
                          />
                          <input
                            type="text"
                            className="input mini-input"
                            placeholder={chosenBank?.accountHint ?? dict.accountNumber}
                            aria-label={`${dict.accountNumber} ${idx + 1}`}
                            value={acc.accountNumber}
                            onChange={(e) =>
                              updateAccountField(acc.id, 'accountNumber', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {setupError && (
                  <div className="err-msg" role="alert">
                    {setupError}
                  </div>
                )}

                <div className="setup-actions">
                  {campaign && (
                    <button
                      type="button"
                      className="btn setup-cancel-btn"
                      onClick={() => setEditingSetup(false)}
                    >
                      {dict.cancel}
                    </button>
                  )}
                  <button
                    type="submit"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    disabled={savingSetup}
                  >
                    {savingSetup ? (
                      <Loader2 size={16} className="spin" />
                    ) : campaign ? (
                      dict.save
                    ) : (
                      dict.start
                    )}
                  </button>
                </div>
              </form>
            </main>
          </div>
        </div>

        <UpdateModal
          visible={updateAvailable}
          isUpdating={isUpdating}
          progress={progress}
          error={updateError}
          lang={lang}
          onUpdate={applyUpdate}
        />
      </>
    );
  }

  // --- COMPACT SINGLE-VIEW LIVE FUNDRAISING DASHBOARD ---
  return (
    <>
      <div className="ff-shell">
        <header className="ff-header">
          <div className="ff-brand">
            <div className="ff-logo">
              <TrendingUp size={16} strokeWidth={2.5} />
            </div>
            <h1 className="ff-brand-title">FundFlow</h1>
          </div>
          {renderHeaderControls(true)}
        </header>

        {showIosHint && (
          <button
            type="button"
            className="btn btn-sm ios-hint-pill align-end"
            onClick={dismissIosHint}
          >
            {dict.iosInstallHint} ×
          </button>
        )}

        <main className="ff-main">
          {/* 1. Compact Animated Hero + Avatar + 2. SMS/Upload Buttons + 3. Bank Icon Cards */}
          <DonationPanel
            targetAmount={campaign.targetAmount}
            currency={campaign.currency}
            accounts={campaign.accounts}
            photoUrl={campaign.photoUrl}
            collected={collected}
            lastAddedAmount={lastAddedAmount}
            pulseKey={pulseKey}
            lang={lang}
            onCelebrate={handleCelebrate}
            onSubmitDonation={handleSubmitDonation}
          />

          {/* 4. Ultra-Compact 2-Column Live Tiers Matrix (Fits in ONE Screen) */}
          <section id="live-tiers-section" className="card tiers-card" aria-label={dict.tiers}>
            <div className="card-head">
              <h2 className="card-title">{dict.tiers}</h2>
            </div>

            <div className="tier-grid">
              {liveTiers.rows.map((row, idx) => {
                const shareWidth =
                  row.revenue > 0 ? Math.max(6, Math.min(100, (row.revenue / maxRevenue) * 100)) : 0;
                const colorClass = row.isOther ? 'other' : `c${idx % 6}`;
                const badgeText = row.isOther ? dict.other : formatNumber(row.amount ?? 0);
                const isActive = row.donors > 0;
                const isHighlighted = highlightedTier === row.key;
                return (
                  <div
                    key={row.key}
                    className={`tier-cell ${row.isOther ? 'is-other-span' : ''} ${isActive ? 'is-active' : 'is-zero'} ${isHighlighted ? 'is-highlight' : ''}`}
                  >
                    <span className={`tier-pill ${colorClass}`}>{badgeText}</span>
                    <div className="tier-cell-mid">
                      <span className="tier-bar-track" aria-hidden="true">
                        <span className="tier-bar-fill" style={{ width: `${shareWidth}%` }} />
                      </span>
                    </div>
                    <div className="tier-cell-nums mono">
                      <span className="tier-cell-donors" title={dict.donors}>
                        {formatNumber(row.donors)}
                      </span>
                      <span className="tier-cell-rev" title={dict.revenue}>
                        {formatNumber(row.revenue)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="tiers-total-strip">
              <span className="tiers-total-label">{dict.total}</span>
              <span className="tiers-total-nums mono">
                <span className="tiers-total-donors">
                  {formatNumber(liveTiers.totalDonors)} {dict.donors}
                </span>
                <span className="tiers-total-rev">
                  {formatNumber(liveTiers.totalRevenue)}
                </span>
              </span>
            </div>
          </section>
        </main>
      </div>

      <UpdateModal
        visible={updateAvailable}
        isUpdating={isUpdating}
        progress={progress}
        error={updateError}
        lang={lang}
        onUpdate={applyUpdate}
      />
    </>
  );
}

export default App;
