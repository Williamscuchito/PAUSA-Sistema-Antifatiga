import { AlertTriangle, Brain, Cpu, Eye, Lock, Sliders } from 'lucide-react';
import { FATIGUE_CATEGORY_META } from '../utils/formatters';

export function SystemInfoPage() {
  return (
    <div className="max-w-4xl space-y-6">
      {/* Non-medical orientative notice */}
      <section className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-6 flex items-start gap-4">
        <AlertTriangle className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-amber-950 dark:text-amber-200">
            Aviso importante: herramienta orientativa, no diagnóstico médico
          </h2>
          <p className="text-xs sm:text-sm leading-relaxed text-amber-900/90 dark:text-amber-200/90">
            PAUSA estima tendencias de fatiga a partir de señales visuales locales, pruebas cognitivas interactivas, autoevaluaciones y tiempo de actividad con el fin de fomentar hábitos saludables de descanso. Sus estimaciones pueden contener errores, nunca sustituyen el criterio de un profesional de la salud y no deben utilizarse para decidir si una persona está en condiciones de conducir vehículos u operar maquinaria.
          </p>
        </div>
      </section>

      {/* Privacy & Local Processing */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Lock className="h-5 w-5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Privacidad y procesamiento local
          </h2>
        </div>
        <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
          <li>El análisis de la cámara web se ejecuta íntegramente en tu navegador mediante MediaPipe Tasks Vision (WebAssembly / WebGL).</li>
          <li>Ninguna imagen ni fotograma de vídeo se graba, almacena ni envía a servidores externos.</li>
          <li>No se realiza reconocimiento facial de identidad ni biometría identificativa.</li>
          <li>Solo se guardan métricas agregadas (duración, puntuaciones, descansos y preferencias) en el almacenamiento local (LocalStorage) del dispositivo, que puedes borrar en cualquier momento desde Configuración.</li>
        </ul>
      </section>

      {/* Facial indicators & calibration */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Eye className="h-5 w-5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Indicadores faciales y calibración individual
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Al activar la cámara de forma explícita, PAUSA permite realizar una <strong>evaluación facial temporizada de 2 minutos (02:00)</strong> con cuenta regresiva visible, calibración individual y control continuo de calidad de fotogramas. Los fotogramas sin rostro, con baja iluminación, contraluz intenso o ángulo extremo se descartan y nunca se interpretan como fatiga.
        </p>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Nota de diseño: la duración de 2 minutos es una decisión de diseño de PAUSA para equilibrar comodidad y observación visual; <strong>no es una duración clínicamente validada</strong>.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Cierre ocular y parpadeo</h3>
            <p className="leading-relaxed">
              Usa los coeficientes <code className="font-mono">eyeBlinkLeft</code> y <code className="font-mono">eyeBlinkRight</code> (con respaldo geométrico EAR). Distingue parpadeos normales (65–480 ms) de cierres prolongados bilaterales (≥ 500 ms) y calcula PERCLOS exclusivamente sobre muestras válidas.
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Apertura de boca y postura</h3>
            <p className="leading-relaxed">
              Evalúa <code className="font-mono">jawOpen</code> exigiendo una apertura sostenida de al menos 1,5 segundos para evitar confundir el habla con un bostezo, y extrae la inclinación de cabeza desde la matriz de transformación facial 4×4. Si al terminar los 2 minutos no hay suficientes muestras fiables, el resultado se marca como <strong>EVALUACIÓN NO FIABLE</strong>.
            </p>
          </div>
        </div>
      </section>

      {/* Estimation Engine & Categories */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Sliders className="h-5 w-5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Motor de estimación de fatiga (0–100)
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Combina tres fuentes con parámetros iniciales configurables (40 % indicadores visuales, 40 % autoevaluación, 20 % tiempo de actividad). Estos pesos no son coeficientes científicos validados y se redistribuyen automáticamente si la cámara está inactiva o su confianza es baja. El tiempo de actividad por sí solo nunca clasifica a una persona como fatigada.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {(['low', 'moderate', 'elevated', 'very_high'] as const).map((cat) => {
            const meta = FATIGUE_CATEGORY_META[cat];
            return (
              <div
                key={cat}
                className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1"
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className={meta.textColorClass}>{meta.label}</span>
                  <span className="font-mono text-slate-500 tabular-nums">{meta.rangeText}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {meta.summary}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Cognitive Evaluation Center & Personal Baseline */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Brain className="h-5 w-5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Centro de Evaluación Cognitiva y referencia personal
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          El módulo cognitivo incluye cinco pruebas interactivas que se ejecutan localmente en el navegador sin cámara: PVT breve (3 min), Test Stroop (~1 min · 24 ensayos), Test Go / No-Go (~1 min · 32 ensayos), N-Back (~1 min · 20 ítems evaluados en niveles 1, 2 y 3) y la Escala de somnolencia Karolinska (10–20 s).
        </p>
        <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
          <li>
            <strong className="font-medium text-slate-800 dark:text-slate-200">Alcance de PVT breve (3 min):</strong> PAUSA mantiene una versión breve de 3 minutos (PVT-B) para no degradar injustificadamente la sensibilidad con pruebas de 1 minuto, pero <strong>no equivale al protocolo estándar de laboratorio de 10 minutos</strong>.
          </li>
          <li>
            <strong className="font-medium text-slate-800 dark:text-slate-200">Referencia individual progresiva (3 sesiones independientes):</strong> se construye con mediana y MAD a partir de al menos 3 sesiones válidas independientes (no repeticiones forzadas en una misma sesión ni la obligación de hacer las 5 pruebas). Mientras no se alcancen 3 sesiones independientes, los resultados se muestran claramente como <strong>preliminares</strong>.
          </li>
          <li>
            <strong className="font-medium text-slate-800 dark:text-slate-200">Separación estricta de condiciones:</strong> nunca se mezclan resultados de escritorio con móvil, distintos métodos de entrada ni niveles diferentes de N-Back.
          </li>
          <li>
            <strong className="font-medium text-slate-800 dark:text-slate-200">Integridad temporal:</strong> los tiempos de reacción se miden con <code className="font-mono">performance.now()</code> desde la presentación efectiva; cambiar de pestaña durante una prueba invalida la ejecución para evitar tiempos artificialmente inflados.
          </li>
          <li>
            <strong className="font-medium text-slate-800 dark:text-slate-200">Dimensión complementaria:</strong> por defecto, el rendimiento cognitivo se muestra aparte del índice 0–100 sin inventar porcentajes científicos no validados (en Configuración existe una opción experimental voluntaria claramente etiquetada).
          </li>
        </ul>
      </section>

      {/* Evaluation Quality & 4 Actionable States */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Eye className="h-5 w-5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Calidad de evaluación y estados de recomendación
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          PAUSA separa de forma explícita la detección del rostro, las señales compatibles con fatiga y la fiabilidad de la evaluación. La ausencia de señales detectadas nunca se interpreta automáticamente como ausencia de fatiga.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
            <h3 className="font-semibold text-emerald-700 dark:text-emerald-400">
              1. Evaluación válida
            </h3>
            <p className="leading-relaxed">
              Existen datos fiables recientes (cámara con buena continuidad/iluminación, autoevaluación vigente o pruebas cognitivas recientes).
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
            <h3 className="font-semibold text-amber-700 dark:text-amber-400">
              2. Parcialmente válida
            </h3>
            <p className="leading-relaxed">
              Alguna fuente es utilizable, pero con cobertura limitada (por ejemplo, pocos fotogramas, autoevaluación con más de 45 min o una sola fuente).
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
            <h3 className="font-semibold text-slate-700 dark:text-slate-300">
              3. Evaluación no fiable
            </h3>
            <p className="leading-relaxed">
              Solo existe tiempo de actividad o la cámara tiene iluminación deficiente, pérdida de rostro o ángulo extremo. Se solicita repetir o autoevaluarse.
            </p>
          </div>
        </div>
      </section>

      {/* Technical limitations */}
      <section className="rounded-xl bg-white dark:bg-[#111C2E] border border-slate-200 dark:border-slate-800 p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <Cpu className="h-5 w-5 text-[#0F5E73] dark:text-[#2DD4BF]" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Limitaciones conocidas y alcance real
          </h2>
        </div>
        <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
          <li>Los umbrales oculares, porcentajes de PERCLOS, puntuaciones 0–100 y reglas de recomendación son <strong>orientativos y heurísticos</strong>; no están validados clínicamente y requieren validación con personas en condiciones reales.</li>
          <li>La iluminación deficiente, contraluz intenso, gafas con reflejos o giros laterales pronunciados (&gt; 32°) degradan la precisión ocular; PAUSA descarta esos fotogramas y marca la evaluación como parcial o no fiable.</li>
          <li>Al cambiar de pestaña del navegador o pausarse el vídeo (&gt; 1,2 s entre fotogramas), el analizador reinicia los temporizadores de cierre ocular/bostezo para prevenir falsas alarmas por saltos de fotogramas.</li>
          <li>El perfil de actividad (como conducción o maquinaria) adapta únicamente las alertas y recomendaciones preventivas; nunca modifica métricas fisiológicas ni declara si una persona es «apta» o «no apta».</li>
          <li>La carga inicial del modelo MediaPipe requiere conexión a internet la primera vez para descargar los archivos WASM y el modelo facial desde CDN oficial.</li>
        </ul>
      </section>
    </div>
  );
}
