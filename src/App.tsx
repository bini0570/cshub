import React, { useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  MonitorDown,
  Moon,
  Plus,
  Settings,
  Sun,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  BankAccount,
  CampaignConfig,
  Language,
  ThemePreference,
  TierGroup,
  VerifiedDonation,
} from './types';
import {
  buildLiveTierRows,
  FIXED_TIERS,
  groupDonationsLocally,
  MAX_DONATION,
  MIN_DONATION,
} from './lib/tiers';
import { formatNumber } from './lib/format';
import {
  loadLanguage,
  loadLocalCampaign,
  loadLocalDonations,
  loadTheme,
  saveLanguage,
  saveLocalCampaign,
  saveLocalDonations,
  saveTheme,
} from './lib/storage';
import { useInstallPrompt } from './lib/useInstallPrompt';
import { useAppUpdate } from './lib/useAppUpdate';
import { UpdateModal } from './components/UpdateModal';
import { DonationPanel } from './components/DonationPanel';
import { t } from './i18n';

const EMPTY_ACCOUNT: BankAccount = { bankName: '', accountName: '', accountNumber: '' };

export function App() {
  const [lang, setLang] = useState<Language>(() => loadLanguage());
  const [theme, setTheme] = useState<ThemePreference>(() => loadTheme());
  const [loading, setLoading] = useState(true);
  const [useServer, setUseServer] = useState(false);

  const [campaign, setCampaign] = useState<CampaignConfig | null>(null);
  const [editingSetup, setEditingSetup] = useState(false);

  // Live verified donations state (starts at all zeros)
  const [collected, setCollected] = useState(0);
  const [donations, setDonations] = useState<VerifiedDonation[]>([]);
  const [tierGroups, setTierGroups] = useState<TierGroup[]>([]);

  // Setup form state
  const [targetStr, setTargetStr] = useState('');
  const [accounts, setAccounts] = useState<BankAccount[]>([{ ...EMPTY_ACCOUNT }]);
  const [savingSetup, setSavingSetup] = useState(false);
  const [setupError, setSetupError] = useState('');

  const dict = t(lang);
  const { canInstall, showIosHint, dismissIosHint, triggerInstall } = useInstallPrompt();
  const { updateAvailable, isUpdating, progress, error: updateError, applyUpdate } = useAppUpdate();

  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveLanguage(lang);
  }, [lang]);

  // Initial load from Cloudflare D1 API (falls back seamlessly to localStorage)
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
            } | null;
          };
          const donData = (await donRes.json()) as {
            total?: number;
            donations?: VerifiedDonation[];
            tierGroups?: TierGroup[];
          };

          if (!active) return;
          setUseServer(true);

          if (campData.campaign && campData.campaign.targetAmount > 0 && campData.campaign.accounts?.length > 0) {
            const loaded: CampaignConfig = {
              targetAmount: campData.campaign.targetAmount,
              minDonation: MIN_DONATION,
              maxDonation: MAX_DONATION,
              accounts: campData.campaign.accounts.slice(0, 3),
              currency: 'ETB',
            };
            setCampaign(loaded);
            saveLocalCampaign(loaded);
          }

          const list = Array.isArray(donData.donations) ? donData.donations : [];
          const groups = Array.isArray(donData.tierGroups)
            ? donData.tierGroups
            : groupDonationsLocally(list);
          setDonations(list);
          setTierGroups(groups);
          setCollected(Number(donData.total ?? 0));
        }
      } catch {
        // Fallback below
      }

      if (!serverReachable && active) {
        const localCamp = loadLocalCampaign();
        if (localCamp) setCampaign(localCamp);
        const localDons = loadLocalDonations();
        setDonations(localDons);
        setTierGroups(groupDonationsLocally(localDons));
        setCollected(localDons.reduce((s, d) => s + d.amount, 0));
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

  const openSetup = () => {
    if (campaign) {
      setTargetStr(String(campaign.targetAmount));
      setAccounts(
        campaign.accounts.length > 0
          ? campaign.accounts.slice(0, 3).map((a) => ({ ...a }))
          : [{ ...EMPTY_ACCOUNT }]
      );
    } else {
      setTargetStr('');
      setAccounts([{ ...EMPTY_ACCOUNT }]);
    }
    setSetupError('');
    setEditingSetup(true);
  };

  const updateAccountField = (idx: number, field: keyof BankAccount, value: string) => {
    setAccounts((prev) => prev.map((a, i) => (i === idx ? { ...a, [field]: value } : a)));
  };

  const addAccountSlot = () => {
    setAccounts((prev) => (prev.length >= 3 ? prev : [...prev, { ...EMPTY_ACCOUNT }]));
  };

  const removeAccountSlot = (idx: number) => {
    setAccounts((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleSaveSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    const target = Math.round(Number(targetStr));
    if (!targetStr || !Number.isFinite(target) || target <= 0) {
      setSetupError(dict.targetErr);
      return;
    }

    const cleanedAccounts = accounts
      .slice(0, 3)
      .map((a) => ({
        bankName: a.bankName.trim(),
        accountName: a.accountName.trim(),
        accountNumber: a.accountNumber.trim(),
      }))
      .filter((a) => a.bankName && a.accountName && a.accountNumber);

    if (cleanedAccounts.length === 0) {
      setSetupError(dict.accountErr);
      return;
    }

    const nextCampaign: CampaignConfig = {
      targetAmount: target,
      minDonation: MIN_DONATION,
      maxDonation: MAX_DONATION,
      accounts: cleanedAccounts,
      currency: 'ETB',
    };

    setSavingSetup(true);
    try {
      if (useServer) {
        const res = await fetch('/api/campaign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextCampaign),
        });
        if (!res.ok) {
          setSetupError(dict.saveErr);
          return;
        }
        const data = (await res.json()) as { campaign?: CampaignConfig };
        const saved: CampaignConfig = data.campaign
          ? { ...data.campaign, currency: 'ETB' }
          : nextCampaign;
        setCampaign(saved);
        saveLocalCampaign(saved);
      } else {
        setCampaign(nextCampaign);
        saveLocalCampaign(nextCampaign);
      }
      setEditingSetup(false);
    } catch {
      // Offline fallback save
      setCampaign(nextCampaign);
      saveLocalCampaign(nextCampaign);
      setEditingSetup(false);
    } finally {
      setSavingSetup(false);
    }
  };

  const handleSubmitDonation = async (entry: {
    amount: number;
    txRef: string;
    provider: string;
    source: 'sms' | 'image' | 'pdf';
    rawExcerpt: string;
  }): Promise<{ ok: true } | { ok: false; duplicate: boolean; error?: string }> => {
    if (useServer) {
      const res = await fetch('/api/donations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
      if (res.status === 409) {
        return { ok: false, duplicate: true };
      }
      if (res.ok) {
        const data = (await res.json()) as {
          total?: number;
          donations?: VerifiedDonation[];
          tierGroups?: TierGroup[];
        };
        const list = Array.isArray(data.donations) ? data.donations : [];
        const groups = Array.isArray(data.tierGroups)
          ? data.tierGroups
          : groupDonationsLocally(list);
        setCollected(Number(data.total ?? 0));
        setDonations(list);
        setTierGroups(groups);
        return { ok: true };
      }
      return { ok: false, duplicate: false, error: dict.scanErr };
    }

    // LocalStorage fallback
    const local = loadLocalDonations();
    if (local.some((d) => d.txRef === entry.txRef)) {
      return { ok: false, duplicate: true };
    }
    const item: VerifiedDonation = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      txRef: entry.txRef,
      amount: entry.amount,
      provider: entry.provider,
      source: entry.source,
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...local];
    saveLocalDonations(next);
    setDonations(next.slice(0, 20));
    setTierGroups(groupDonationsLocally(next));
    setCollected(next.reduce((s, d) => s + d.amount, 0));
    return { ok: true };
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
          <span>{dict.install}</span>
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
          <span>{dict.setup}</span>
        </button>
      )}
      <div className="seg" role="group" aria-label="Language">
        <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
          EN
        </button>
        <button type="button" className={lang === 'am' ? 'active' : ''} onClick={() => setLang('am')}>
          አማ
        </button>
      </div>
      <button
        type="button"
        className="btn btn-icon"
        style={{ height: 30, width: 30 }}
        onClick={toggleTheme}
        aria-label="Toggle theme"
      >
        {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
      </button>
    </div>
  );

  // --- LOADING ---
  if (loading) {
    return (
      <div className="setup-page">
        <Loader2 size={26} className="spin" style={{ color: 'var(--accent-text)' }} />
      </div>
    );
  }

  // --- CAMPAIGN SETUP SCREEN (Target + 1 to 3 Bank Accounts) ---
  if (!campaign || editingSetup) {
    return (
      <>
        <div
          className="setup-page"
          aria-hidden={updateAvailable || undefined}
          {...(updateAvailable ? ({ inert: '' } as Record<string, unknown>) : {})}
        >
          <div className="setup-box setup-box-wide">
            <div className="ff-header">
              <div className="ff-brand">
                <div className="ff-logo">
                  <TrendingUp size={17} strokeWidth={2.5} />
                </div>
                <span>FundFlow</span>
              </div>
              {renderHeaderControls(false)}
            </div>

            {showIosHint && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={dismissIosHint}
                style={{ alignSelf: 'center', fontSize: 12, color: 'var(--accent-text)' }}
              >
                {dict.iosInstallHint} ×
              </button>
            )}

            <form className="setup-card" onSubmit={handleSaveSetup} noValidate>
              {/* Target Amount */}
              <div className="field">
                <label htmlFor="s-target">{dict.target}</label>
                <div className="input-wrap">
                  <input
                    id="s-target"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="input has-unit"
                    placeholder="0"
                    value={targetStr}
                    onChange={(e) => setTargetStr(e.target.value)}
                  />
                  <span className="unit">ETB</span>
                </div>
              </div>

              {/* Displayed Fixed Range + Other preview */}
              <div className="field">
                <label>{dict.rangeLabel}</label>
                <div className="chips">
                  {FIXED_TIERS.map((amt, i) => (
                    <span key={amt} className={`chip ${i === 0 ? 'first' : ''}`}>
                      {formatNumber(amt)}
                    </span>
                  ))}
                  <span className="chip other-chip">{dict.other}</span>
                </div>
              </div>

              {/* Bank Accounts (1 to 3) */}
              <div className="accounts-setup">
                <div className="accounts-setup-head">
                  <span className="card-title">{dict.bankAccounts} ({accounts.length}/3)</span>
                  {accounts.length < 3 && (
                    <button type="button" className="btn btn-sm" onClick={addAccountSlot}>
                      <Plus size={13} />
                      <span>{dict.addAccount}</span>
                    </button>
                  )}
                </div>

                {accounts.map((acc, idx) => (
                  <div key={idx} className="account-slot">
                    <div className="account-slot-head">
                      <span>{dict.bankAccount} {idx + 1}</span>
                      {accounts.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-icon btn-sm"
                          style={{ width: 26, height: 26, color: 'var(--danger-text)', borderColor: 'transparent', background: 'var(--danger-soft)' }}
                          onClick={() => removeAccountSlot(idx)}
                          aria-label={`Remove account ${idx + 1}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                    <div className="row-2">
                      <input
                        type="text"
                        className="input mini-input text-input"
                        placeholder={dict.bankName}
                        value={acc.bankName}
                        onChange={(e) => updateAccountField(idx, 'bankName', e.target.value)}
                      />
                      <input
                        type="text"
                        className="input mini-input text-input"
                        placeholder={dict.accountHolder}
                        value={acc.accountName}
                        onChange={(e) => updateAccountField(idx, 'accountName', e.target.value)}
                      />
                    </div>
                    <input
                      type="text"
                      className="input mini-input"
                      placeholder={dict.accountNumber}
                      value={acc.accountNumber}
                      onChange={(e) => updateAccountField(idx, 'accountNumber', e.target.value)}
                    />
                  </div>
                ))}
              </div>

              {setupError && <div className="err-msg">{setupError}</div>}

              <div className="setup-actions">
                {campaign && (
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 44 }}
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
                  {savingSetup ? <Loader2 size={16} className="spin" /> : campaign ? dict.save : dict.start}
                </button>
              </div>
            </form>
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

  // --- LIVE FUNDRAISING MAIN PAGE ---
  return (
    <>
      <div
        className="ff-shell"
        aria-hidden={updateAvailable || undefined}
        {...(updateAvailable ? ({ inert: '' } as Record<string, unknown>) : {})}
      >
        <header className="ff-header">
          <div className="ff-brand">
            <div className="ff-logo">
              <TrendingUp size={17} strokeWidth={2.5} />
            </div>
            <span>FundFlow</span>
          </div>
          {renderHeaderControls(true)}
        </header>

        {showIosHint && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={dismissIosHint}
            style={{ alignSelf: 'flex-end', fontSize: 12, color: 'var(--accent-text)' }}
          >
            {dict.iosInstallHint} ×
          </button>
        )}

        {/* 1. Target Battery Bar + 2. Bank Accounts + 3. SMS / Upload Verify */}
        <DonationPanel
          targetAmount={campaign.targetAmount}
          currency={campaign.currency}
          accounts={campaign.accounts}
          collected={collected}
          donations={donations}
          lang={lang}
          onSubmitDonation={handleSubmitDonation}
        />

        {/* 5. Live Donation Tiers (Finora Category List — starts at 0) */}
        <section id="live-tiers-section" className="card tiers-card" aria-label={dict.tiers}>
          <div className="card-head">
            <span className="card-title">{dict.tiers}</span>
            <span className="sum-pill">
              {formatNumber(liveTiers.totalDonors)} {dict.donors}
            </span>
          </div>

          <div className="tier-list">
            <div className="tier-list-head">
              <span>{dict.amount}</span>
              <span className="num">{dict.donors}</span>
              <span className="num">{dict.revenue}</span>
            </div>

            {liveTiers.rows.map((row, idx) => {
              const shareWidth =
                row.revenue > 0 ? Math.max(4, Math.min(100, (row.revenue / maxRevenue) * 100)) : 0;
              const colorClass = row.isOther ? 'other' : `c${idx % 6}`;
              const badgeText = row.isOther ? '+' : String(row.amount ?? '');
              return (
                <div key={row.key} className="tier-item">
                  <div className="tier-item-left">
                    <span className={`tier-dot ${colorClass}`} aria-hidden="true">
                      {badgeText}
                    </span>
                    <div className="tier-item-info">
                      <span className={`tier-item-name ${row.isOther ? 'other' : 'mono'}`}>
                        {row.isOther ? dict.other : formatNumber(row.amount ?? 0)}
                      </span>
                      <span className="tier-bar-track" aria-hidden="true">
                        <span className="tier-bar-fill" style={{ width: `${shareWidth}%` }} />
                      </span>
                    </div>
                  </div>
                  <span className="tier-item-donors mono">{formatNumber(row.donors)}</span>
                  <span className="tier-item-rev mono">{formatNumber(row.revenue)}</span>
                </div>
              );
            })}
          </div>

          <div className="tiers-total-strip">
            <span>{dict.total}</span>
            <span className="num mono">{formatNumber(liveTiers.totalDonors)}</span>
            <span className="num mono tiers-total-rev">
              {formatNumber(liveTiers.totalRevenue)}
            </span>
          </div>
        </section>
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
