import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Upload,
  X,
} from 'lucide-react';
import type { Language } from '../types';
import { formatFileSize, formatNumber } from '../lib/format';
import {
  computeBufferHash,
  extractTextFromImage,
  extractTextFromPdf,
  ReceiptNetworkError,
} from '../lib/receiptParser';
import {
  attachLightDismissFallback,
  cancelDialogClosing,
  closeDialogSmoothly,
} from '../lib/dialog';
import { t } from '../i18n';

export type VerifyModalMode = 'sms' | 'upload' | null;

interface VerifyModalProps {
  mode: VerifyModalMode;
  currency: string;
  lang: Language;
  onClose: () => void;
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

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MIN_UPLOAD_BYTES = 1024;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export const VerifyModal: React.FC<VerifyModalProps> = ({
  mode,
  currency,
  lang,
  onClose,
  onSubmitDonation,
}) => {
  const dict = t(lang);
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const smsInputRef = useRef<HTMLTextAreaElement | null>(null);
  const uploadLabelRef = useRef<HTMLLabelElement | null>(null);
  const successDoneRef = useRef<HTMLButtonElement | null>(null);
  const prevModeRef = useRef<VerifyModalMode>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef(0);

  const [displayMode, setDisplayMode] = useState<'sms' | 'upload'>('sms');
  const [smsText, setSmsText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [scanPct, setScanPct] = useState(0);
  const [status, setStatus] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  const activeMode = mode ?? displayMode;

  const cancelInFlight = () => {
    sessionIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  };

  // Cleanup preview URL safely
  useEffect(() => {
    if (!selectedFile || !isImageFile(selectedFile)) {
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreviewUrl(null);
    };
  }, [selectedFile]);

  // Reset form ONLY when opening (null -> mode) or switching modes — avoids flashing empty form mid-exit
  useEffect(() => {
    const prev = prevModeRef.current;
    prevModeRef.current = mode;

    if (mode && mode !== prev) {
      cancelInFlight();
      setDisplayMode(mode);
      setThumbBroken(false);
      setStatus(null);
      setVerifying(false);
      setScanPct(0);
      setDragging(false);
      setSmsText('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } else if (!mode && prev) {
      cancelInFlight();
      setVerifying(false);
      setScanPct(0);
    }
  }, [mode]);

  // Focus Done button when verification succeeds
  useEffect(() => {
    if (status?.kind === 'ok') {
      const raf = requestAnimationFrame(() => successDoneRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
  }, [status]);

  // Open/close native modal <dialog> cleanly with cancelDialogClosing guard
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (mode) {
      cancelDialogClosing(dialog);
      if (!dialog.open) {
        dialog.showModal();
      }
      const raf = requestAnimationFrame(() => {
        if (mode === 'sms') {
          smsInputRef.current?.focus();
        } else {
          uploadLabelRef.current?.focus();
        }
      });
      return () => cancelAnimationFrame(raf);
    } else if (dialog.open) {
      void closeDialogSmoothly(dialog);
    }
  }, [mode]);

  // Attach native close/cancel hooks & closedby fallback
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      cancelInFlight();
      dialog.returnValue = '';
      dialog.removeAttribute('data-closing');
      onClose();
    };

    const handleCancel = (e: Event) => {
      e.preventDefault();
      cancelInFlight();
      void closeDialogSmoothly(dialog);
    };

    const detachLightDismiss = attachLightDismissFallback(dialog, () => {
      cancelInFlight();
      void closeDialogSmoothly(dialog);
    });

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      detachLightDismiss();
      cancelInFlight();
    };
  }, [onClose]);

  const requestClose = () => {
    cancelInFlight();
    const dialog = dialogRef.current;
    if (!dialog) {
      onClose();
      return;
    }
    void closeDialogSmoothly(dialog);
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setSmsText(clip);
        setStatus(null);
        smsInputRef.current?.focus();
      }
    } catch {
      smsInputRef.current?.focus();
    }
  };

  const pickFile = (file: File | null) => {
    setThumbBroken(false);
    setPreviewUrl(null);
    setSelectedFile(file);
    setStatus(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0] ?? null;
    if (f) pickFile(f);
  };

  const handleVerifySms = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    const trimmed = smsText.trim();
    if (!trimmed) {
      setStatus({ kind: 'err', text: dict.wrongTx });
      return;
    }

    cancelInFlight();
    const mySession = sessionIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    setVerifying(true);
    try {
      const res = await onSubmitDonation(
        { rawText: trimmed, source: 'sms' },
        controller.signal
      );
      if (mySession !== sessionIdRef.current) return;

      if (!res.ok) {
        setStatus({
          kind: 'err',
          text: res.kind === 'conn' ? dict.connErr : dict.wrongTx,
        });
        return;
      }

      setSmsText('');
      setStatus({
        kind: 'ok',
        text: `${dict.verified} · +${formatNumber(res.amount)} ${currency}`,
      });
    } catch (err) {
      if (mySession !== sessionIdRef.current || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setStatus({ kind: 'err', text: dict.connErr });
    } finally {
      if (mySession === sessionIdRef.current) {
        abortRef.current = null;
        setVerifying(false);
      }
    }
  };

  const handleVerifyUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    if (!selectedFile) {
      setStatus({ kind: 'err', text: dict.wrongTx });
      return;
    }

    const pdf = isPdfFile(selectedFile);
    const image = isImageFile(selectedFile);

    if (
      (!pdf && !image) ||
      selectedFile.size < MIN_UPLOAD_BYTES ||
      selectedFile.size > MAX_UPLOAD_BYTES
    ) {
      setStatus({ kind: 'err', text: dict.wrongTx });
      return;
    }

    cancelInFlight();
    const mySession = sessionIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    setVerifying(true);
    setScanPct(5);
    try {
      const buffer = await selectedFile.arrayBuffer();
      if (mySession !== sessionIdRef.current) return;

      const fileHash = await computeBufferHash(buffer);
      if (mySession !== sessionIdRef.current) return;

      const onProgress = (pct: number) => {
        if (mySession === sessionIdRef.current) setScanPct(pct);
      };

      const text = pdf
        ? await extractTextFromPdf(buffer, onProgress, controller.signal)
        : await extractTextFromImage(selectedFile, onProgress, controller.signal);

      if (mySession !== sessionIdRef.current) return;

      if (!text.trim()) {
        setStatus({ kind: 'err', text: dict.wrongTx });
        return;
      }

      const res = await onSubmitDonation(
        {
          rawText: text,
          source: pdf ? 'pdf' : 'image',
          fileHash,
        },
        controller.signal
      );
      if (mySession !== sessionIdRef.current) return;

      if (!res.ok) {
        setStatus({
          kind: 'err',
          text: res.kind === 'conn' ? dict.connErr : dict.wrongTx,
        });
        return;
      }

      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setStatus({
        kind: 'ok',
        text: `${dict.verified} · +${formatNumber(res.amount)} ${currency}`,
      });
    } catch (err) {
      if (mySession !== sessionIdRef.current || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setStatus({
        kind: 'err',
        text: err instanceof ReceiptNetworkError ? dict.connErr : dict.wrongTx,
      });
    } finally {
      if (mySession === sessionIdRef.current) {
        abortRef.current = null;
        setVerifying(false);
        setScanPct(0);
      }
    }
  };

  const pdfSelected = selectedFile ? isPdfFile(selectedFile) : false;

  return (
    <dialog
      ref={dialogRef}
      className="ff-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, unknown>)}
    >
      <div className="ff-dialog-inner">
        <div className="ff-dialog-head">
          <div className="ff-dialog-title-wrap">
            <span className="ff-dialog-icon" aria-hidden="true">
              {activeMode === 'sms' ? <MessageSquare size={18} /> : <Upload size={18} />}
            </span>
            <h1 id={titleId} className="ff-dialog-title">
              {activeMode === 'sms' ? dict.smsTitle : dict.uploadTitle}
            </h1>
          </div>
          <button
            type="button"
            className="btn btn-icon ff-dialog-close"
            onClick={requestClose}
            aria-label={dict.close}
          >
            <X size={16} />
          </button>
        </div>

        {status?.kind === 'ok' ? (
          <div className="modal-success-state" role="status">
            <div className="modal-success-badge" aria-hidden="true">
              <CheckCircle2 size={34} strokeWidth={2.2} />
            </div>
            <div className="modal-success-text mono">{status.text}</div>
            <button
              ref={successDoneRef}
              type="button"
              className="btn btn-primary modal-submit-btn"
              onClick={requestClose}
            >
              {dict.done}
            </button>
          </div>
        ) : activeMode === 'sms' ? (
          <form onSubmit={handleVerifySms} className="verify-form">
            <div className="sms-input-shell">
              <textarea
                ref={smsInputRef}
                className="input sms-textarea"
                rows={4}
                value={smsText}
                onChange={(e) => {
                  setSmsText(e.target.value);
                  if (status) setStatus(null);
                }}
                placeholder={dict.smsPlaceholder}
                aria-label={dict.smsTitle}
              />
              <button
                type="button"
                className="btn btn-sm sms-paste-btn"
                onClick={handlePasteClipboard}
              >
                <ClipboardPaste size={13} />
                <span>{dict.paste}</span>
              </button>
            </div>

            {status?.kind === 'err' && (
              <div className="verify-status err" role="alert">
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{status.text}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary modal-submit-btn"
              disabled={verifying}
            >
              {verifying ? (
                <>
                  <Loader2 size={16} className="spin" />
                  <span>{dict.verifying}</span>
                </>
              ) : (
                dict.verify
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyUpload} className="verify-form">
            <label
              ref={uploadLabelRef}
              tabIndex={-1}
              className={`upload-zone ${selectedFile ? 'has-file' : ''} ${dragging ? 'is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,.pdf,image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,application/pdf"
                className="sr-only"
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
              {selectedFile ? (
                <div className="upload-selected-rich">
                  {previewUrl && !thumbBroken ? (
                    <img
                      src={previewUrl}
                      alt=""
                      className="upload-thumb"
                      onError={() => setThumbBroken(true)}
                    />
                  ) : (
                    <span className="upload-file-icon" aria-hidden="true">
                      {pdfSelected ? <FileText size={22} /> : <ImageIcon size={22} />}
                    </span>
                  )}
                  <div className="upload-file-meta">
                    <span className="upload-filename">{selectedFile.name}</span>
                    <span className="upload-filesize mono">
                      {formatFileSize(selectedFile.size)}
                    </span>
                  </div>
                  <span className="upload-change-pill">{dict.replace}</span>
                </div>
              ) : (
                <div className="upload-empty-rich">
                  <span className="upload-empty-circle" aria-hidden="true">
                    <Upload size={22} />
                  </span>
                  <span className="upload-empty-label">{dict.uploadHint}</span>
                </div>
              )}
            </label>

            {verifying && (
              <div className="scan-progress-wrap">
                <div className="scan-progress-meta" role="status">
                  <span>{dict.verifying}</span>
                  <span className="mono">{scanPct}%</span>
                </div>
                <div
                  className="scan-track"
                  role="progressbar"
                  aria-label={dict.verifying}
                  aria-valuenow={scanPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div className="scan-fill" style={{ width: `${Math.max(4, scanPct)}%` }} />
                </div>
              </div>
            )}

            {status?.kind === 'err' && (
              <div className="verify-status err" role="alert">
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{status.text}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary modal-submit-btn"
              disabled={verifying || !selectedFile}
            >
              {verifying ? (
                <>
                  <Loader2 size={16} className="spin" />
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
      </div>
    </dialog>
  );
};
