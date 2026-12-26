import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquare,
  Upload,
} from 'lucide-react';
import type { BankAccount, Language, VerifiedDonation } from '../types';
import { formatNumber, formatPercent } from '../lib/format';
import {
  extractTextFromImage,
  extractTextFromPdf,
  parseReceiptText,
} from '../lib/receiptParser';
import { t } from '../i18n';

interface DonationPanelProps {
  targetAmount: number;
  currency: string;
  accounts: BankAccount[];
  collected: number;
  donations: VerifiedDonation[];
  lang: Language;
  onSubmitDonation: (entry: {
    amount: number;
    txRef: string;
    provider: string;
    source: 'sms' | 'image' | 'pdf';
    rawExcerpt: string;
  }) => Promise<{ ok: true } | { ok: false; duplicate: boolean; error?: string }>;
}

export const DonationPanel: React.FC<DonationPanelProps> = ({
  targetAmount,
  currency,
  accounts,
  collected,
  donations,
  lang,
  onSubmitDonation,
}) => {
  const dict = t(lang);
  const [tab, setTab] = useState<'sms' | 'upload'>('sms');
  const [smsText, setSmsText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [scanPct, setScanPct] = useState(0);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [status, setStatus] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const verifySectionRef = useRef<HTMLElement | null>(null);
  const accountsSectionRef = useRef<HTMLElement | null>(null);

  const scrollTo = (el: HTMLElement | null) => {
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const scrollToTiers = () => {
    document.getElementById('live-tiers-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const copyAccountNumber = async (num: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(num);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = num;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx(null), 1600);
  };

  const handleVerifySms = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (!smsText.trim()) {
      setStatus({ kind: 'err', text: dict.smsEmptyErr });
      return;
    }

    setVerifying(true);
    try {
      const parsed = parseReceiptText(smsText);
      if (!parsed) {
        setStatus({ kind: 'err', text: dict.noAmountErr });
        return;
      }

      const saved = await onSubmitDonation({
        ...parsed,
        source: 'sms',
      });

      if (!saved.ok) {
        setStatus({
          kind: 'err',
          text: saved.duplicate ? dict.duplicateErr : saved.error || dict.scanErr,
        });
        return;
      }

      setSmsText('');
      setStatus({
        kind: 'ok',
        text: `+${formatNumber(parsed.amount)} ${currency} · ${parsed.provider} (${parsed.txRef})`,
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (!selectedFile) {
      setStatus({ kind: 'err', text: dict.fileEmptyErr });
      return;
    }

    const isPdf =
      selectedFile.type === 'application/pdf' ||
      selectedFile.name.toLowerCase().endsWith('.pdf');
    const isImage = selectedFile.type.startsWith('image/');

    if (!isPdf && !isImage) {
      setStatus({ kind: 'err', text: dict.fileTypeErr });
      return;
    }

    setVerifying(true);
    setScanPct(5);
    try {
      const text = isPdf
        ? await extractTextFromPdf(selectedFile, setScanPct)
        : await extractTextFromImage(selectedFile, setScanPct);

      const parsed = parseReceiptText(text);
      if (!parsed) {
        setStatus({ kind: 'err', text: dict.noAmountErr });
        return;
      }

      const saved = await onSubmitDonation({
        ...parsed,
        source: isPdf ? 'pdf' : 'image',
      });

      if (!saved.ok) {
        setStatus({
          kind: 'err',
          text: saved.duplicate ? dict.duplicateErr : saved.error || dict.scanErr,
        });
        return;
      }

      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setStatus({
        kind: 'ok',
        text: `+${formatNumber(parsed.amount)} ${currency} · ${parsed.provider} (${parsed.txRef})`,
      });
    } catch {
      setStatus({ kind: 'err', text: dict.scanErr });
    } finally {
      setVerifying(false);
      setScanPct(0);
    }
  };

  const pctRaw = targetAmount > 0 ? (collected / targetAmount) * 100 : 0;
  const pctClamped = Math.max(0, Math.min(100, pctRaw));
  const cappedDisplay = Math.min(collected, targetAmount);
  const remaining = Math.max(0, targetAmount - collected);

  return (
    <div className="donation-stack">
      {/* 1. Finora-Style Deep Forest Emerald Hero Target & Battery Card */}
      <section className="hero-target-card" aria-label={dict.donationProgress}>
        <div className="hero-top">
          <div>
            <div className="hero-label">{dict.donationProgress}</div>
            <div className="hero-amount-line">
              <span className="hero-raised mono">{formatNumber(cappedDisplay)}</span>
              <span className="hero-of mono">
                / {formatNumber(targetAmount)} {currency}
              </span>
            </div>
          </div>
          <span className="hero-pct-badge mono">{formatPercent(pctClamped, 1)}</span>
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
            <div className="battery-fill" style={{ width: `${pctClamped}%` }} />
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
          <span>
            {remaining > 0 ? `${formatNumber(remaining)} ${dict.left}` : dict.targetReached}
          </span>
          <span>{formatNumber(targetAmount)}</span>
        </div>
      </section>

      {/* 2. Finora Circular Quick-Action Buttons Row */}
      <nav className="quick-actions" aria-label="Quick actions">
        <button
          type="button"
          className={`quick-btn ${tab === 'sms' ? 'active' : ''}`}
          onClick={() => {
            setTab('sms');
            setStatus(null);
            scrollTo(verifySectionRef.current);
          }}
        >
          <span className="quick-circle">
            <MessageSquare size={20} />
          </span>
          <span>{dict.smsTab}</span>
        </button>

        <button
          type="button"
          className={`quick-btn ${tab === 'upload' ? 'active' : ''}`}
          onClick={() => {
            setTab('upload');
            setStatus(null);
            scrollTo(verifySectionRef.current);
          }}
        >
          <span className="quick-circle">
            <Upload size={20} />
          </span>
          <span>{dict.uploadTab}</span>
        </button>

        <button
          type="button"
          className="quick-btn"
          onClick={() => scrollTo(accountsSectionRef.current)}
        >
          <span className="quick-circle">
            <Building2 size={20} />
          </span>
          <span>{dict.bankAccount}</span>
        </button>

        <button type="button" className="quick-btn" onClick={scrollToTiers}>
          <span className="quick-circle">
            <Layers size={20} />
          </span>
          <span>{dict.tiers}</span>
        </button>
      </nav>

      {/* 3. Bank Accounts Cards (1 to 3) */}
      <section ref={accountsSectionRef} aria-label={dict.bankAccounts} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="section-heading">
          <span className="card-title">{dict.bankAccounts}</span>
        </div>
        <div className="accounts-grid">
          {accounts.map((acc, idx) => (
            <div key={`${acc.accountNumber}-${idx}`} className="card account-card">
              <div className="account-top">
                <div className="account-bank-wrap">
                  <span className="account-icon">
                    <Building2 size={17} />
                  </span>
                  <span className="account-bank">{acc.bankName}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm account-copy-btn"
                  onClick={() => copyAccountNumber(acc.accountNumber, idx)}
                  aria-label={`${dict.copy} ${acc.bankName}`}
                >
                  {copiedIdx === idx ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedIdx === idx ? dict.copied : dict.copy}</span>
                </button>
              </div>
              <div className="account-holder">{acc.accountName}</div>
              <div className="account-number mono">{acc.accountNumber}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. SMS / Screenshot / PDF Verification Card */}
      <section ref={verifySectionRef} className="card verify-card">
        <div className="seg verify-tabs" role="tablist" aria-label="Verify method">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sms'}
            className={tab === 'sms' ? 'active' : ''}
            onClick={() => {
              setTab('sms');
              setStatus(null);
            }}
          >
            <MessageSquare size={14} />
            <span>{dict.smsTab}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'upload'}
            className={tab === 'upload' ? 'active' : ''}
            onClick={() => {
              setTab('upload');
              setStatus(null);
            }}
          >
            <Upload size={14} />
            <span>{dict.uploadTab}</span>
          </button>
        </div>

        {tab === 'sms' ? (
          <form onSubmit={handleVerifySms} className="verify-form">
            <textarea
              className="input sms-textarea"
              rows={3}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder={dict.smsPlaceholder}
              aria-label={dict.smsTab}
            />
            <button type="submit" className="btn btn-primary" disabled={verifying}>
              {verifying ? (
                <>
                  <Loader2 size={15} className="spin" />
                  <span>{dict.verifying}</span>
                </>
              ) : (
                dict.verify
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyUpload} className="verify-form">
            <label className={`upload-zone ${selectedFile ? 'has-file' : ''}`}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSelectedFile(f);
                  setStatus(null);
                }}
              />
              {selectedFile ? (
                <div className="upload-selected">
                  {selectedFile.type === 'application/pdf' ||
                  selectedFile.name.toLowerCase().endsWith('.pdf') ? (
                    <FileText size={22} style={{ color: 'var(--accent-text)' }} />
                  ) : (
                    <ImageIcon size={22} style={{ color: 'var(--accent-text)' }} />
                  )}
                  <span className="upload-filename">{selectedFile.name}</span>
                </div>
              ) : (
                <div className="upload-empty">
                  <Upload size={22} style={{ color: 'var(--muted)' }} />
                  <span>{dict.uploadHint}</span>
                </div>
              )}
            </label>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={verifying || !selectedFile}
            >
              {verifying ? (
                <>
                  <Loader2 size={15} className="spin" />
                  <span>
                    {dict.verifying} {scanPct > 0 ? `${scanPct}%` : ''}
                  </span>
                </>
              ) : (
                dict.verify
              )}
            </button>
          </form>
        )}

        {status && (
          <div className={`verify-status ${status.kind}`} role="status">
            {status.kind === 'ok' ? (
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
            ) : (
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
            )}
            <span className="mono">{status.text}</span>
          </div>
        )}

        {donations.length > 0 && (
          <div className="recent-list">
            {donations.slice(0, 5).map((d) => (
              <div key={d.id} className="recent-row">
                <div className="recent-left">
                  <span className="recent-badge">
                    {d.source === 'pdf' ? (
                      <FileText size={15} />
                    ) : d.source === 'image' ? (
                      <ImageIcon size={15} />
                    ) : (
                      <MessageSquare size={15} />
                    )}
                  </span>
                  <div className="recent-meta">
                    <span className="recent-provider">{d.provider}</span>
                    <span className="recent-ref mono">{d.txRef}</span>
                  </div>
                </div>
                <span className="recent-amt mono">+{formatNumber(d.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
