import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import { toastBus } from '../lib/api.js';

const TYPE_STYLES = {
  success: {
    icon: CheckCircle2,
    border: 'border-[#3B8266]/50',
    accent: 'text-[#52A683]',
  },
  error: {
    icon: AlertCircle,
    border: 'border-[#D46A5E]/60',
    accent: 'text-[#D46A5E]',
  },
  warning: {
    icon: AlertTriangle,
    border: 'border-[#D99B42]/60',
    accent: 'text-[#D99B42]',
  },
  info: {
    icon: Info,
    border: 'border-[#52A683]/40',
    accent: 'text-[#52A683]',
  },
};

export default function ToastContainer() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const unsub = toastBus.subscribe((toast) => {
      setToasts((prev) => [...prev.slice(-4), toast]);
      if (toast.duration > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== toast.id));
        }, toast.duration);
      }
    });
    return unsub;
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const style = TYPE_STYLES[toast.type] || TYPE_STYLES.info;
        const Icon = style.icon;

        return (
          <div
            key={toast.id}
            className={`dp-card pointer-events-auto rounded-xl p-3.5 shadow-xl border ${style.border} flex items-start gap-3 transition-all`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${style.accent}`} />
            <div className="flex-1 min-w-0">
              {toast.title && (
                <p className="text-sm font-semibold text-[var(--dp-text)]">
                  {toast.title}
                </p>
              )}
              {toast.message && (
                <p className="text-xs text-[var(--dp-text-secondary)] mt-0.5 leading-relaxed">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                setToasts((prev) => prev.filter((t) => t.id !== toast.id))
              }
              className="text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] p-0.5 rounded"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
