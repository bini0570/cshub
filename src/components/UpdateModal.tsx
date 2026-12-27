import React, { useEffect, useId, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Language } from '../types';
import { t } from '../i18n';

interface UpdateModalProps {
  visible: boolean;
  isUpdating: boolean;
  progress: number;
  error: boolean;
  lang: Language;
  onUpdate: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  visible,
  isUpdating,
  progress,
  error,
  lang,
  onUpdate,
}) => {
  const dict = t(lang);
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const actionBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (visible && !dialog.open) {
      dialog.showModal();
      const raf = requestAnimationFrame(() => actionBtnRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    } else if (!visible && dialog.open) {
      dialog.close();
    }
  }, [visible]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      // Guard against Safari / repeated-Esc dismissal bypassing mandatory update lock
      if (visible && !dialog.open) {
        dialog.showModal();
      }
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [visible]);

  return (
    <dialog
      ref={dialogRef}
      className="ff-dialog update-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'none' } as Record<string, unknown>)}
    >
      <div className="update-card">
        <div className="update-icon">
          <RefreshCw size={22} className={isUpdating ? 'spin' : ''} />
        </div>

        <h1 id={titleId} className="update-title">
          {isUpdating ? dict.updating : dict.updateAvailable}
        </h1>

        {isUpdating ? (
          <div className="update-progress-wrap">
            <div className="update-pct mono">{progress}%</div>
            <div
              className="update-track"
              role="progressbar"
              aria-label={dict.updating}
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="update-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="err-msg" role="alert">
                {dict.updateError}
              </div>
            )}
            <button
              ref={actionBtnRef}
              type="button"
              className="btn btn-primary update-btn"
              onClick={onUpdate}
            >
              {error ? dict.retryUpdate : dict.updateNow}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
};
