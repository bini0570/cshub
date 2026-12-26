import React from 'react';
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
  if (!visible) return null;
  const dict = t(lang);

  return (
    <div
      className="update-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
    >
      <div className="update-card">
        <div className="update-icon">
          <RefreshCw size={22} className={isUpdating ? 'spin' : ''} />
        </div>

        <h2 id="update-modal-title" className="update-title">
          {isUpdating ? dict.updating : dict.updateAvailable}
        </h2>

        {isUpdating ? (
          <div className="update-progress-wrap">
            <div className="update-pct mono">{progress}%</div>
            <div
              className="update-track"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="update-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          <>
            {error && <div className="err-msg">{dict.updateError}</div>}
            <button
              type="button"
              className="btn btn-primary update-btn"
              onClick={onUpdate}
            >
              {error ? dict.retryUpdate : dict.updateNow}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
