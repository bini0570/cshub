import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Upload,
  AlertCircle,
} from 'lucide-react';
import type { Language } from '../types';
import { formatNumber, formatPercent } from '../lib/format';
import {
  extractTextFromImage,
  extractTextFromPdf,
  parseReceiptText,
} from '../lib/receiptParser';
import { t } from '../i18n';

export interface VerifiedDonation {
  id: string | number;
  txRef: string;
  amount: number;
  provider: string;
  source: 'sms' | 'image' | 'pdf';
  createdAt: string;
}

const LOCAL_DONATIONS_KEY = 'fundflow-verified-donations-v1';

function loadLocalDonations(): VerifiedDonation[] {
  try {
    const raw = localStorage.getItem(LOCAL_DONATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalDonations(list: VerifiedDonation[]): void {
  try {
    localStorage.setItem(LOCAL_DONATIONS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

interface DonationPanelProps {
  targetAmount: number;
  currency: string;
  lang: Language;
}

export const DonationPanel: React.FC<DonationPanelProps> = ({
  targetAmount,
  currency,
  lang,
}) => {
  const dict = t(lang);
  const [tab, setTab] = useState<'sms' | 'upload'>('sms');
  const [smsText, setSmsText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [scanPct, setScanPct] = useState(0);
  const [status, setStatus] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [donations, setDonations] = useState<VerifiedDonation[]>([]);
  const [collected, setCollected] = useState(0);
  const [useServer, setUseServer] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load verified donations from Cloudflare D1 API (fallback to localStorage)
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('/api/donations', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            total?: number;
            donations?: VerifiedDonation[];
          };
          if (!active) return;
          setUseServer(true);
          setCollected(Number(data.total ?? 0));
          setDonations(Array.isArray(data.donations) ? data.donations : []);
          return;
        }
      } catch {
        // Fallback to localStorage below
      }
      if (!active) return;
      const local = loadLocalDonations();
      setDonations(local);
      setCollected(local.reduce((s, d) => s + d.amount, 0));
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const persistVerified = async (entry: {
    amount: number;
    txRef: string;
    provider: string;
    source: 'sms' | 'image' | 'pdf';
    rawExcerpt: string;
  }) => {
    if (useServer) {
      const res = await fetch('/api/donations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
      if (res.status === 409) {
        return { ok: false as const, duplicate: true };
      }
      if (res.ok) {
        const data = (await res.json()) as {
          total?: number;
          donations?: VerifiedDonation[];
        };
        setCollected(Number(data.total ?? 0));
        setDonations(Array.isArray(data.donations) ? data.donations : []);
        return { ok: true as const, duplicate: false };
      }
    }

    // Local fallback when API/D1 is unreachable
    const local = loadLocalDonations();
    if (local.some((d) => d.txRef === entry.txRef)) {
      return { ok: false as const, duplicate: true };
    }
    const nextItem: VerifiedDonation = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      txRef: entry.txRef,
      amount: entry.amount,
      provider: entry.provider,
      source: entry.source,
      createdAt: new Date().toISOString(),
    };
    const next = [nextItem, ...local];
    saveLocalDonations(next);
    setDonations(next.slice(0, 20));
    setCollected(next.reduce((s, d) => s + d.amount, 0));
    return { ok: true as const, duplicate: false };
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

      const saved = await persistVerified({
        ...parsed,
        source: 'sms',
      });

      if (!saved.ok && saved.duplicate) {
        setStatus({ kind: 'err', text: dict.duplicateErr });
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

      const saved = await persistVerified({
        ...parsed,
        source: isPdf ? 'pdf' : 'image',
      });

      if (!saved.ok && saved.duplicate) {
        setStatus({ kind: 'err', text: dict.duplicateErr });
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
      {/* Battery-Style Donation Progress Bar */}
      <section className="card battery-card" aria-label={dict.donationProgress}>
        <div className="battery-top">
          <div className="battery-amounts">
            <span className="battery-raised mono">
              {formatNumber(cappedDisplay)}
            </span>
            <span className="battery-of mono">
              / {formatNumber(targetAmount)} {currency}
            </span>
          </div>
          <span className="battery-pct mono">{formatPercent(pctClamped, 1)}</span>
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
              className="battery-fill"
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

        <div className="battery-foot mono">
          <span>0</span>
          <span>
            {remaining > 0
              ? `${formatNumber(remaining)} ${dict.left}`
              : dict.targetReached}
          </span>
          <span>{formatNumber(targetAmount)}</span>
        </div>
      </section>

      {/* SMS / Upload Verification Card */}
      <section className="card verify-card">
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
            <button
              type="submit"
              className="btn btn-primary"
              disabled={verifying}
            >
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
                  <span className="recent-provider">{d.provider}</span>
                  <span className="recent-ref mono">{d.txRef}</span>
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
