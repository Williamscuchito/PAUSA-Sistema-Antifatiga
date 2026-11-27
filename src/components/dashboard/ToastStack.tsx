import { AlertTriangle, Bell, CheckCircle2, Coffee, Info, X } from 'lucide-react';
import { AppNotification } from '../../types';

interface ToastStackProps {
  notifications: AppNotification[];
  onDismiss: (id: string) => void;
  onAction: (actionType: AppNotification['actionType'], id: string) => void;
}

export function ToastStack({ notifications, onDismiss, onAction }: ToastStackProps) {
  const visible = notifications.slice(0, 2);
  if (visible.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-40 flex flex-col gap-2 sm:w-full sm:max-w-sm pointer-events-none"
    >
      {visible.map((item) => {
        const Icon =
          item.type === 'break'
            ? Coffee
            : item.type === 'assessment'
              ? Bell
              : item.type === 'warning'
                ? AlertTriangle
                : item.type === 'success'
                  ? CheckCircle2
                  : Info;

        const iconColor =
          item.type === 'break'
            ? 'text-teal-600 dark:text-teal-400'
            : item.type === 'warning'
              ? 'text-amber-600 dark:text-amber-400'
              : item.type === 'success'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-[#0F5E73] dark:text-[#2DD4BF]';

        return (
          <div
            key={item.id}
            className="pointer-events-auto rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700 shadow-lg p-4 flex items-start gap-3"
          >
            <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
            <div className="flex-1 min-w-0 space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {item.title}
              </p>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {item.message}
              </p>
              {item.actionLabel && item.actionType && (
                <button
                  type="button"
                  onClick={() => onAction(item.actionType, item.id)}
                  className="mt-1.5 inline-flex text-xs font-semibold text-[#0F5E73] dark:text-[#2DD4BF] hover:underline"
                >
                  {item.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              aria-label="Cerrar notificación"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
