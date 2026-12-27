import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Heart,
  MessageSquare,
  Upload,
} from 'lucide-react';
import type { BankAccount, Language } from '../types';
import { formatNumber, formatPercent } from '../lib/format';
import { resolveBank } from '../lib/banks';
import { VerifyModal, type VerifyModalMode } from './VerifyModal';
import { t } from '../i18n';

interface DonationPanelProps {
  targetAmount: number;
  currency: string;
  accounts: BankAccount[];
  photoUrl?: string | null;
  collected: number;
  lastAddedAmount: number | null;
  pulseKey: number;
  lang: Language;
  onCelebrate?: () => void;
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

/** Smoothly counts up the displayed total when a verified donation arrives */
function useAnimatedNumber(target: number, durationMs = 680): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const startVal = currentRef.current;
    if (startVal === target) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      const id = window.requestAnimationFrame(() => {
        currentRef.current = target;
        setDisplay(target);
      });
      return () => window.cancelAnimationFrame(id);
    }

    let rafId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startTime) / durationMs);
      // Ease-out quart
      const eased = 1 - Math.pow(1 - elapsed, 4);
      const next = Math.round(startVal + (target - startVal) * eased);
      currentRef.current = next;
      setDisplay(next);
      if (elapsed < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

export const DonationPanel: React.FC<DonationPanelProps> = ({
  targetAmount,
  currency,
  accounts,
  photoUrl,
  collected,
  lastAddedAmount,
  pulseKey,
  lang,
  onCelebrate,
  onSubmitDonation,
}) => {
  const dict = t(lang);
  const [modalMode, setModalMode] = useState<VerifyModalMode>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [pulsingKey, setPulsingKey] = useState<number>(0);

  const cappedCollected = Math.min(collected, targetAmount);
  const animatedRaised = useAnimatedNumber(cappedCollected);

  useEffect(() => {
    if (pulseKey <= 0) return;
    const startId = window.setTimeout(() => setPulsingKey(pulseKey), 0);
    const endId = window.setTimeout(() => {
      setPulsingKey((curr) => (curr === pulseKey ? 0 : curr));
    }, 1800);
    return () => {
      window.clearTimeout(startId);
      window.clearTimeout(endId);
    };
  }, [pulseKey]);

  const handleCloseModal = useCallback(() => {
    setModalMode(null);
    onCelebrate?.();
  }, [onCelebrate]);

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
    }, 1700);
  };

  const pctRaw = targetAmount > 0 ? (collected / targetAmount) * 100 : 0;
  const pctClamped = Math.max(0, Math.min(100, pctRaw));
  const remaining = Math.max(0, targetAmount - collected);
  const reached = targetAmount > 0 && remaining === 0;
  const isPulsing = pulsingKey > 0;

  return (
    <div className="donation-stack">
      {/* 1. Compact Animated Emerald Hero Card with Recipient Avatar & Living Battery Bar */}
      <section
        className={`hero-target-card ${isPulsing ? 'is-pulsing' : ''} ${reached ? 'is-reached' : ''}`}
        aria-label={dict.donationProgress}
      >
        <div className="hero-orb hero-orb-1" aria-hidden="true" />
        <div className="hero-orb hero-orb-2" aria-hidden="true" />
        {isPulsing && <span key={`ring-${pulsingKey}`} className="hero-pulse-ring" aria-hidden="true" />}

        {isPulsing && lastAddedAmount && (
          <span key={`plus-${pulsingKey}`} className="hero-float-plus mono" aria-hidden="true">
            +{formatNumber(lastAddedAmount)}
          </span>
        )}

        <div className="hero-top">
          <div className="hero-identity">
            <div className="hero-avatar" aria-hidden={!photoUrl}>
              {photoUrl ? (
                <img src={photoUrl} alt={dict.recipientAlt} />
              ) : (
                <Heart size={20} strokeWidth={2.2} />
              )}
            </div>
            <div className="hero-metric">
              <div className="hero-label">{dict.donationProgress}</div>
              <div className="hero-amount-line">
                <span className="hero-raised mono">{formatNumber(animatedRaised)}</span>
                <span className="hero-of mono">
                  / {formatNumber(targetAmount)} {currency}
                </span>
              </div>
            </div>
          </div>
          <span className={`hero-pct-badge mono ${reached ? 'reached' : ''}`}>
            {reached && <CheckCircle2 size={12} aria-hidden="true" />}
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
            >
              {pctClamped > 0 && <span className="battery-spark" aria-hidden="true" />}
            </div>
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

      {/* 2. Compact SMS & Upload Action Pair (Pop-up Modals) */}
      <div className="verify-action-pair" role="group" aria-label={dict.verifyGroupLabel}>
        <button
          type="button"
          className="verify-action-btn primary-action"
          onClick={() => setModalMode('sms')}
        >
          <span className="verify-action-icon" aria-hidden="true">
            <MessageSquare size={17} />
          </span>
          <span className="verify-action-label">{dict.smsTab}</span>
        </button>

        <button
          type="button"
          className="verify-action-btn"
          onClick={() => setModalMode('upload')}
        >
          <span className="verify-action-icon" aria-hidden="true">
            <Upload size={17} />
          </span>
          <span className="verify-action-label">{dict.uploadTab}</span>
        </button>
      </div>

      {/* 3. Compact Bank Accounts — Official Bank Icon Only (NO written bank name text) */}
      <section className="accounts-section" aria-label={dict.bankAccounts}>
        <div
          className={`accounts-grid count-${Math.min(3, Math.max(1, accounts.length))}`}
        >
          {accounts.map((acc, idx) => {
            const isCopied = copiedIdx === idx;
            const bank = resolveBank(acc.bankId, acc.bankName);
            const bankLabel = bank?.name ?? acc.bankName;
            return (
              <div key={`${acc.accountNumber}-${idx}`} className="card account-card">
                <div className="account-left">
                  <span className="bank-logo-tile" title={bankLabel}>
                    {bank ? (
                      <img src={bank.logo} alt={bankLabel} />
                    ) : (
                      <Building2
                        size={18}
                        role="img"
                        style={{ color: '#0b6649' }}
                        aria-label={bankLabel}
                      />
                    )}
                  </span>
                  <div className="account-meta">
                    <div className="account-holder">{acc.accountName}</div>
                    <div className="account-number mono">{acc.accountNumber}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm account-copy-btn ${isCopied ? 'copied' : ''}`}
                  onClick={() => copyAccountNumber(acc.accountNumber, idx)}
                  aria-label={`${dict.copy} ${bankLabel}`}
                >
                  {isCopied ? <Check size={12} /> : <Copy size={12} />}
                  <span className="copy-label">{isCopied ? dict.copied : dict.copy}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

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
