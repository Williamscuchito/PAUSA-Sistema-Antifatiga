import { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Coffee,
  Eye,
  FlaskConical,
  HelpCircle,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ActionableGuidance, EvaluationPopupPayload } from '../../types';
import {
  ACTION_STATE_META,
  QUALITY_LEVEL_META,
  formatTimeShort,
} from '../../utils/formatters';
import { SafetyAlertBanner } from './SafetyAlertBanner';

interface EvaluationResultModalProps {
  payload: EvaluationPopupPayload | null;
  isCurrentlyDriving: boolean;
  onClose: () => void;
  onPrimaryAction: (action: ActionableGuidance['primaryButtonAction'], guidance: ActionableGuidance) => void;
  onOpenProfile: () => void;
}

export function EvaluationResultModal({
  payload,
  isCurrentlyDriving,
  onClose,
  onPrimaryAction,
  onOpenProfile,
}: EvaluationResultModalProps) {
  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [payload, onClose]);

  if (!payload) return null;

  const { guidance } = payload;
  const stateMeta = ACTION_STATE_META[guidance.state];
  const qualityMeta = QUALITY_LEVEL_META[payload.dataQualityLevel];

  const StateIcon =
    guidance.state === 'rest_recommended'
      ? ShieldAlert
      : guidance.state === 'caution'
        ? AlertTriangle
        : guidance.state === 'no_clear_signals'
          ? CheckCircle2
          : HelpCircle;

  const PrimaryIcon =
    guidance.primaryButtonAction === 'start_break'
      ? Coffee
      : guidance.primaryButtonAction === 'open_assessment'
        ? ClipboardCheck
        : ArrowRight;

  const detailButtonLabel =
    payload.detailTarget === 'monitoring'
      ? 'Cerrar y ver indicadores'
      : payload.detailTarget === 'evaluation_battery'
        ? 'Cerrar y ver resumen completo'
        : 'Cerrar y ver detalle de resultados';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="eval-result-modal-title"
        data-testid="evaluation-result-modal"
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
      >
        {/* Top State Header */}
        <div
          className={`px-6 py-5 border-b ${stateMeta.surfaceClass} ${stateMeta.borderClass} flex items-start justify-between gap-4`}
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {payload.sourceTitle}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatTimeShort(payload.completedAt)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{payload.durationLabel}</span>
              {payload.isSimulated && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono font-bold uppercase text-amber-800 dark:text-amber-300">
                    <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                    SIMULACIÓN
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2.5 pt-0.5">
              <StateIcon
                className={`h-6 w-6 shrink-0 ${stateMeta.textColorClass}`}
                aria-hidden="true"
              />
              <h2
                id="eval-result-modal-title"
                className={`font-display text-lg sm:text-xl font-bold tracking-tight ${stateMeta.textColorClass}`}
              >
                {guidance.stateLabel}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de resultados"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/80 transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* High-risk / KSS >= 8 Safety Protocol Banner */}
          {guidance.safetyAlert?.active && (
            <SafetyAlertBanner
              alert={guidance.safetyAlert}
              isSimulated={payload.isSimulated}
              onStartBreak={
                isCurrentlyDriving
                  ? undefined
                  : () => {
                      onPrimaryAction('start_break', guidance);
                      onClose();
                    }
              }
              onOpenProfile={() => {
                onClose();
                onOpenProfile();
              }}
            />
          )}

          {/* Brief Explanation */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Explicación
            </p>
            <p className="text-sm sm:text-base font-medium leading-relaxed text-slate-900 dark:text-slate-100">
              {guidance.needRestAnswer}
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {guidance.shortReason}
            </p>
          </div>

          {/* Primary Result + Data Quality Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Resultado principal
              </span>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {payload.mainResultTitle}
              </p>
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {payload.mainResultValue}
              </p>
              {payload.mainResultSubtext && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                  {payload.mainResultSubtext}
                </p>
              )}
              {payload.preliminaryNotice && (
                <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 pt-1 leading-snug">
                  {payload.preliminaryNotice}
                </p>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                Calidad de los datos
              </span>
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${qualityMeta.dotClass}`}
                  aria-hidden="true"
                />
                <p className={`text-sm font-semibold ${qualityMeta.textColorClass}`}>
                  {payload.dataQualityLabel}
                </p>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                {payload.dataQualityDetail}
              </p>
              {payload.dataQualityReasons.length > 0 && (
                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                  {payload.dataQualityReasons.slice(0, 3).map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Explicit Recommendation & Next Action */}
          <div className="rounded-xl bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700/80 p-4 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F5E73] dark:text-[#2DD4BF]">
              Recomendación y acción siguiente
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {guidance.actionTitle}
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {guidance.actionDescription}
            </p>
          </div>

          {/* Optional Design / Methodological Note */}
          {payload.designNote && (
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5">
              {payload.designNote}
            </p>
          )}

          {/* Prudent Non-Aptitude Disclaimer */}
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {guidance.prudentDisclaimer}
          </p>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>{detailButtonLabel}</span>
          </button>

          {!isCurrentlyDriving && (
            <button
              type="button"
              onClick={() => {
                onPrimaryAction(guidance.primaryButtonAction, guidance);
                onClose();
              }}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${stateMeta.buttonClass}`}
            >
              <PrimaryIcon className="h-4 w-4" aria-hidden="true" />
              <span>{guidance.primaryButtonLabel}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
