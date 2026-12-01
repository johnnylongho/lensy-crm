import React from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

interface ToastPopupProps {
  type: ToastType;
  message: string;
  title?: string;
  onClose?: () => void;
  position?: 'top-right' | 'bottom-right';
}

/**
 * Popup thông báo chuẩn giao diện Warm Studio Clean đồng nhất toàn hệ thống Lensy CRM.
 */
export const ToastPopup: React.FC<ToastPopupProps> = ({
  type,
  message,
  title,
  onClose,
  position = 'top-right',
}) => {
  const positionClass =
    position === 'bottom-right'
      ? 'fixed bottom-5 right-5 z-50'
      : 'fixed top-6 right-6 z-50';

  const variantStyles = {
    success: {
      accent: 'border-l-4 border-l-emerald-500',
      iconWrap:
        'bg-emerald-50 text-emerald-600 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
      Icon: CheckCircle2,
    },
    error: {
      accent: 'border-l-4 border-l-rose-500',
      iconWrap:
        'bg-rose-50 text-rose-600 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30',
      Icon: AlertTriangle,
    },
    info: {
      accent: 'border-l-4 border-l-orange-500',
      iconWrap:
        'bg-orange-50 text-orange-600 border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30',
      Icon: Info,
    },
  }[type];

  const { Icon } = variantStyles;

  return (
    <div className={`${positionClass} max-w-md animate-fadeIn font-sans`}>
      <div
        className={`p-3.5 sm:p-4 rounded-2xl bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-slate-200/90 dark:border-zinc-800 ${variantStyles.accent} shadow-[0_10px_30px_-8px_rgba(15,23,42,0.16)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] flex items-start gap-3`}
      >
        <div
          className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${variantStyles.iconWrap}`}
        >
          <Icon className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0 pt-0.5">
          {title && (
            <p className="text-xs font-bold text-slate-900 dark:text-white tracking-tight mb-0.5">
              {title}
            </p>
          )}
          <p className="text-xs font-medium text-slate-700 dark:text-zinc-200 leading-relaxed">
            {message}
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
            aria-label="Đóng thông báo"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
