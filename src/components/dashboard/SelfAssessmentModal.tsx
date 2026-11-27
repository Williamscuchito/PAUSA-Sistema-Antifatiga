import React, { useState } from 'react';
import { ClipboardCheck, X } from 'lucide-react';
import { SelfAssessmentInput } from '../../types';

interface SelfAssessmentModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: SelfAssessmentInput) => void;
}

interface QuestionSpec {
  key: keyof SelfAssessmentInput;
  prompt: string;
  labels: [string, string, string, string, string];
}

const QUESTIONS: QuestionSpec[] = [
  {
    key: 'perceivedTiredness',
    prompt: '¿Qué nivel de cansancio percibes actualmente?',
    labels: ['Nada', 'Leve', 'Moderado', 'Alto', 'Muy alto'],
  },
  {
    key: 'concentrationLevel',
    prompt: '¿Cómo sientes tu concentración?',
    labels: ['Muy alta', 'Buena', 'Normal', 'Dispersa', 'Muy baja'],
  },
  {
    key: 'eyeStrain',
    prompt: '¿Experimentas cansancio visual?',
    labels: ['Ninguno', 'Leve', 'Moderado', 'Notable', 'Intenso'],
  },
  {
    key: 'needForBreak',
    prompt: '¿Sientes necesidad de descansar?',
    labels: ['No', 'Poco', 'Pronto', 'Sí', 'Urgente'],
  },
];

export function SelfAssessmentModal({ open, onClose, onSubmit }: SelfAssessmentModalProps) {
  const [answers, setAnswers] = useState<SelfAssessmentInput>({
    perceivedTiredness: 2,
    concentrationLevel: 2,
    eyeStrain: 2,
    needForBreak: 2,
  });

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(answers);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="self-assessment-title"
    >
      <div className="w-full max-w-xl rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="self-assessment-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Autoevaluación breve de bienestar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cuestionario orientativo (no clínico) para ajustar tu estimación de fatiga.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar autoevaluación"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-6">
          {QUESTIONS.map((q) => {
            const current = answers[q.key];
            return (
              <fieldset key={q.key} className="space-y-2.5">
                <legend className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {q.prompt}
                </legend>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((value) => {
                    const selected = current === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            [q.key]: value,
                          }))
                        }
                        aria-pressed={selected}
                        className={`flex flex-col items-center justify-center py-2.5 px-1.5 rounded-lg border text-center transition-colors ${
                          selected
                            ? 'bg-[#0F5E73] text-white border-[#0F5E73] dark:bg-[#167A93] dark:border-[#2DD4BF]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900/60 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          {value}
                        </span>
                        <span
                          className={`text-[11px] mt-0.5 leading-tight ${
                            selected ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {q.labels[value - 1]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-sm font-medium bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1C8CA8] transition-colors"
            >
              Guardar autoevaluación
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
