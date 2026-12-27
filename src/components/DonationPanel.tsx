import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  MessageSquare,
  Upload,
} from 'lucide-react';
import type { BankAccount, Language } from '../types';
import { formatNumber, formatPercent } from '../lib/format';
import { VerifyModal, type VerifyModalMode } from './VerifyModal';
import { t } from '../i18n';

interface DonationPanelProps {
  targetAmount: number;
  currency: string;
  accounts: BankAccount[];
  collected: number;
  pulseKey: number;
  lang: Language;
  onSubmitDonation: (
    entry: {
      rawText: string;
      source: 'sms' | 'image' | 'pdf';
      fileHash?: string;
    },
    signal?: AbortSignal
  ) => Promise<
    | { ok: true; amount: number; provider: string }
    | { ok: false; kind: 'wrong' | 'conn' }
  >;
}

export const DonationPanel: React.FC<DonationPanelProps> = ({
  targetAmount,
  currency,
  accounts,
  collected,
  pulseKey,
  lang,
  onSubmitDonation,
}) => {
  const dict = t(lang);
  const [modalMode, setModalMode] = useState<VerifyModalMode>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [pulsing, setPulsing] = useState(false);

  useEffect(() => {
    if (pulseKey <= 0) return;
    setPulsing(true);
    const id = window.setTimeout(() => setPulsing(false), 950);
    return () => window.clearTimeout(id);
  }, [pulseKey]);

  const handleCloseModal = useCallback(() => {
    setModalMode(null);
  }, []);

  const copyAccountNumber = async (num: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(num);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = num;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedIdx(idx);
    window.setTimeout(() => {
      setCopiedIdx((prev) => (prev === idx ? null : prev));
    }, 1800);
  };

  const pctRaw = targetAmount > 0 ? (collected / targetAmount) * 100 : 0;
  const pctClamped = Math.max(0, Math.min(100, pctRaw));
  const cappedDisplay = Math.min(collected, targetAmount);
  const remaining = Math.max(0, targetAmount - collected);
  const reached = targetAmount > 0 && remaining === 0;

  return (
    <div className="donation-stack">
      {/* 1. Deep Forest Emerald Hero Target & 10-Segment Battery Card */}
      <section
        className={`hero-target-card ${pulsing ? 'is-pulsing' : ''} ${reached ? 'is-reached' : ''}`}
        aria-label={dict.donationProgress}
      >
        <div className="hero-top">
          <div className="hero-metric">
            <div className="hero-label">{dict.donationProgress}</div>
            <div className="hero-amount-line">
              <span className="hero-raised mono">{formatNumber(cappedDisplay)}</span>
              <span className="hero-of mono">
                / {formatNumber(targetAmount)} {currency}
              </span>
            </div>
          </div>
          <span className={`hero-pct-badge mono ${reached ? 'reached' : ''}`}>
            {reached && <CheckCircle2 size={13} aria-hidden="true" />}
            <span>{formatPercent(pctClamped, 1)}</span>
          </span>
        </div>

        <div
          className="battery-shell"
          role="progressbar"
          aria-valuenow={Math.round(pctClamped)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={dict.donationProgress}
        >
          <div className="battery-body">
            <div
              className={`battery-fill ${pctClamped > 0 ? 'has-charge' : ''}`}
              style={{ width: `${pctClamped}%` }}
            />
            <div className="battery-segments" aria-hidden="true">
              {Array.from({ length: 10 }).map((_, i) => (
                <span key={i} className="battery-seg" />
              ))}
            </div>
          </div>
          <div className="battery-cap" aria-hidden="true" />
        </div>

        <div className="hero-foot mono">
          <span>0</span>
          <span className="hero-remaining">
            {remaining > 0 ? `${formatNumber(remaining)} ${dict.left}` : dict.targetReached}
          </span>
          <span>{formatNumber(targetAmount)}</span>
        </div>
      </section>

      {/* 2. SMS & Upload Action Buttons Only (Open Centered Pop-up Modals) */}
      <div className="verify-action-pair" role="group" aria-label="Verify donation">
        <button
          type="button"
          className="verify-action-btn primary-action"
          onClick={() => setModalMode('sms')}
        >
          <span className="verify-action-icon" aria-hidden="true">
            <MessageSquare size={20} />
          </span>
          <span className="verify-action-label">{dict.smsTab}</span>
        </button>

        <button
          type="button"
          className="verify-action-btn"
          onClick={() => setModalMode('upload')}
        >
          <span className="verify-action-icon" aria-hidden="true">
            <Upload size={20} />
          </span>
          <span className="verify-action-label">{dict.uploadTab}</span>
        </button>
      </div>

      {/* 3. Bank Accounts Cards (1 to 3 Horizontal Finora Cards) */}
      <section className="accounts-section" aria-label={dict.bankAccounts}>
        <div className="section-heading">
          <h2 className="card-title">{dict.bankAccounts}</h2>
        </div>
        <div className="accounts-list">
          {accounts.map((acc, idx) => {
            const isCopied = copiedIdx === idx;
            return (
              <div key={`${acc.accountNumber}-${idx}`} className="card account-card">
                <div className="account-left">
                  <span className="account-icon" aria-hidden="true">
                    <Building2 size={18} />
                  </span>
                  <div className="account-meta">
                    <div className="account-bank-line">
                      <span className="account-bank">{acc.bankName}</span>
                      <span className="account-sep" aria-hidden="true">·</span>
                      <span className="account-holder">{acc.accountName}</span>
                    </div>
                    <div className="account-number mono">{acc.accountNumber}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm account-copy-btn ${isCopied ? 'copied' : ''}`}
                  onClick={() => copyAccountNumber(acc.accountNumber, idx)}
                  aria-label={`${dict.copy} ${acc.bankName}`}
                >
                  {isCopied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{isCopied ? dict.copied : dict.copy}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pop-up Verification Modals (SMS & Upload Transaction) */}
      <VerifyModal
        mode={modalMode}
        currency={currency}
        lang={lang}
        onClose={handleCloseModal}
        onSubmitDonation={onSubmitDonation}
      />
    </div>
  );
};
