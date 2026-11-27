import {
  Activity,
  ArrowRight,
  Camera,
  ClipboardList,
  FlaskConical,
  Lock,
  Moon,
  Sun,
} from 'lucide-react';
import { MonitoringMode } from '../types';

interface WelcomePageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSelectMode: (mode: MonitoringMode) => void;
}

export function WelcomePage({ theme, onToggleTheme, onSelectMode }: WelcomePageProps) {
  return (
    <div className="min-h-screen bg-[#F6F8FA] text-slate-900 dark:bg-[#0B1320] dark:text-slate-100 flex flex-col">
      {/* Minimal top header */}
      <header className="w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F5E73] text-white dark:bg-[#167A93]">
            <Activity className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight">PAUSA</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C2E] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          <span>{theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8 sm:py-12 flex flex-col justify-center space-y-12">
        <div className="max-w-3xl space-y-4">
          <p className="text-sm font-medium text-[#0F5E73] dark:text-[#2DD4BF]">
            Bienestar digital y gestión inteligente de descansos
          </p>
          <h1
            className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Detecta señales de fatiga a tiempo y descansa en el momento oportuno
          </h1>
          <p className="text-base sm:text-lg leading-relaxed text-slate-600 dark:text-slate-300 max-w-2xl">
            PAUSA combina indicadores faciales procesados localmente en tu navegador, autoevaluaciones breves y tu tiempo de actividad para ofrecer recomendaciones personalizadas de descanso.
          </p>
        </div>

        {/* 3 Mode Selection Cards */}
        <section aria-label="Elegir modo de inicio" className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Option 1: Camera */}
          <button
            type="button"
            onClick={() => onSelectMode('camera')}
            className="group text-left rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 hover:border-[#0F5E73] dark:hover:border-[#2DD4BF] p-6 flex flex-col justify-between gap-6 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E73]"
          >
            <div className="space-y-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Monitoreo con cámara
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Analiza parpadeos, cierres oculares prolongados, bostezos y postura de cabeza localmente mediante MediaPipe. La cámara solo se activa cuando tú la autorizas.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 text-sm font-medium text-[#0F5E73] dark:text-[#2DD4BF]">
              <span>Configurar cámara local</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </div>
          </button>

          {/* Option 2: No Camera */}
          <button
            type="button"
            onClick={() => onSelectMode('no-camera')}
            className="group text-left rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 hover:border-[#0F5E73] dark:hover:border-[#2DD4BF] p-6 flex flex-col justify-between gap-6 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E73]"
          >
            <div className="space-y-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                <ClipboardList className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Monitoreo sin cámara
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Utiliza la aplicación sin activar ningún dispositivo. Combina autoevaluaciones periódicas rápidas con tu tiempo de actividad y recordatorios de pausa.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 text-sm font-medium text-[#0F5E73] dark:text-[#2DD4BF]">
              <span>Entrar sin cámara</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </div>
          </button>

          {/* Option 3: Demo Mode */}
          <button
            type="button"
            onClick={() => onSelectMode('demo')}
            className="group text-left rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 hover:border-[#0F5E73] dark:hover:border-[#2DD4BF] p-6 flex flex-col justify-between gap-6 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E73]"
          >
            <div className="space-y-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <FlaskConical className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-2">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Modo demostración
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Prueba los cuatro niveles de fatiga con indicadores faciales simulados, alertas y recomendaciones sin necesidad de cámara ni afectar tus estadísticas reales.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 text-sm font-medium text-[#0F5E73] dark:text-[#2DD4BF]">
              <span>Probar simulación</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </div>
          </button>
        </section>

        {/* Privacy & Non-medical disclaimer strip */}
        <footer className="pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <span>
              Privacidad local: no se graban fotos ni vídeos, no se envían imágenes a servidores y los registros se guardan únicamente en este navegador.
            </span>
          </div>
          <span className="shrink-0">Herramienta orientativa · No es un diagnóstico médico</span>
        </footer>
      </main>
    </div>
  );
}
