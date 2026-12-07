
import React, { useEffect } from 'react';

// ==========================================
// NOTICE COMPONENT
// ==========================================

type NoticeType = 'success' | 'error' | 'info' | 'warning';

interface NoticeProps {
  message: string;
  type?: NoticeType;
  duration?: number;
  reload?: boolean;
  onClose: () => void;
}

const Notice: React.FC<NoticeProps> = ({
  message,
  type = 'success',
  duration = 1000,
  reload = false,
  onClose,
}) => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onClose();

      if (reload) {
        window.location.reload();
      }
    }, duration);

    return () => window.clearTimeout(timer);
  }, [duration, reload, onClose]);

  const styles: Record<NoticeType, string> = {
    success: ' bg-emerald-950/80 border border-emerald-500/50 text-emerald-300',
    error: ' bg-red-950/80 border border-red-500/50 text-red-300',
    info: 'bg-blue-950/80 border border-blue-500/50 text-blue-300',
    warning: 'bg-yellow-950/80 border border-yellow-500/50 text-yellow-300',
  };

  return (
    <div
      className={`fixed right-5 top-8 z-[9999] flex min-w-[280px] max-w-sm items-center justify-between gap-4 rounded-lg px-4 py-3 shadow-lg ${styles[type]}`}
      role="alert"
    >
      <span className="text-sm font-medium">{message}</span>

      <button
        type="button"
        onClick={onClose}
        className="text-xl leading-none opacity-80 hover:opacity-100"
        aria-label="Close notification"
      >
        ×
      </button>
    </div>
  );
};

// ==========================================
// CONFIRMATION MODAL COMPONENT
// ==========================================

export interface ConfirmationModalProps {
  isOpen: boolean;
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  type?: 'danger' | 'warning' | 'info';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title = 'Are you sure?',
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  type = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  const styles = {
    danger: {
      icon: 'bg-red-100 text-red-600 dark:bg-red-500/10 dark:text-red-400',
      button: 'bg-red-600 hover:bg-red-700 focus:ring-red-500',
    },
    warning: {
      icon: 'bg-yellow-100 text-yellow-600 dark:bg-yellow-500/10 dark:text-yellow-400',
      button: 'bg-yellow-500 hover:bg-yellow-600 focus:ring-yellow-500',
    },
    info: {
      icon: 'bg-blue-100 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400',
      button: 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-500',
    },
    success: {
      icon: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
      button: 'bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500',
    },
  };

  const currentStyle = styles[type];

  return (
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-900"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmation-title"
        aria-describedby="confirmation-message"
      >
        {/* Header */}
        <div className="flex items-center gap-4 border-b border-gray-100 p-6 dark:border-gray-800">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${currentStyle.icon}`}
          >
            {type === 'info' ? (
              <svg
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M13 16h-1v-4h-1m1-4h.01M12 22a10 10 0 110-20 10 10 0 010 20z"
                />
              </svg>
            ) : (
              <svg
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                />
              </svg>
            )}
          </div>

          <div>
            <h2
              id="confirmation-title"
              className="text-lg font-semibold text-gray-900 dark:text-white"
            >
              {title}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Please review this action.
            </p>
          </div>
        </div>

        {/* Message */}
        <div className="p-6">
          <p
            id="confirmation-message"
            className="text-sm leading-relaxed text-gray-600 dark:text-gray-300"
          >
            {message}
          </p>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 border-t border-gray-100 p-5 dark:border-gray-800">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            {cancelText}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${currentStyle.button}`}
          >
            {loading && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            )}

            {loading ? 'Please wait...' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// DEFAULT EXPORT
// ==========================================

export default Notice;
