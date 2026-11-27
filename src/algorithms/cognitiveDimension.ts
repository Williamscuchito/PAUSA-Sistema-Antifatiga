import {
  BaselineComparison,
  BaselineComparisonStatus,
  CognitiveDimensionAssessment,
  CognitiveTestResult,
  CognitiveTestType,
} from '../types/cognitive';
import { compareResultToPersonalBaseline } from './personalBaseline';

const RECENT_WINDOW_MS = 6 * 60 * 60_000; // Consider cognitive evaluations within the last 6 hours as current context
const TEST_TYPES: CognitiveTestType[] = ['pvt', 'stroop', 'gonogo', 'nback', 'kss'];

/**
 * Evaluates the complementary "Rendimiento Cognitivo" dimension from recent valid tests
 * and personal baselines, WITHOUT inventing unvalidated scientific percentage weights.
 */
export function evaluateCognitiveDimension(
  allResults: CognitiveTestResult[],
  now: number = Date.now(),
  subjectiveTirednessScore: number | null = null
): CognitiveDimensionAssessment {
  const validReal = allResults
    .filter((r) => r.valid && !r.isSimulated)
    .sort((a, b) => b.completedAt - a.completedAt);

  const latestByTest: Partial<Record<CognitiveTestType, CognitiveTestResult>> = {};
  const comparisonsByTest: Partial<Record<CognitiveTestType, BaselineComparison>> = {};

  for (const type of TEST_TYPES) {
    const latest = validReal.find(
      (r) => r.testType === type && now - r.completedAt <= RECENT_WINDOW_MS
    );
    if (latest) {
      latestByTest[type] = latest;
      comparisonsByTest[type] = compareResultToPersonalBaseline(latest, validReal);
    }
  }

  const recentEvaluatedTypes = Object.keys(latestByTest) as CognitiveTestType[];
  const objectiveTypes = recentEvaluatedTypes.filter((t) => t !== 'kss');

  const kssResult = latestByTest.kss;
  const latestKssScore = kssResult && kssResult.testType === 'kss' ? kssResult.metrics.score : null;
  const latestKssTimestamp = kssResult ? kssResult.completedAt : null;

  const highSleepinessAlert = latestKssScore !== null && latestKssScore >= 8;
  const elevatedSleepiness = latestKssScore !== null && latestKssScore >= 7;
  const elevatedSubjective =
    elevatedSleepiness || (subjectiveTirednessScore !== null && subjectiveTirednessScore >= 60);

  let testsWithBaselineCount = 0;
  let relevantChangesCount = 0;
  let mildVariationsCount = 0;
  const repeatedPatternTests: CognitiveTestType[] = [];

  for (const type of objectiveTypes) {
    const comp = comparisonsByTest[type];
    if (!comp || comp.status === 'insufficient') continue;
    testsWithBaselineCount += 1;
    if (comp.status === 'relevant_change') {
      relevantChangesCount += 1;
    } else if (comp.status === 'mild_variation') {
      mildVariationsCount += 1;
    }
    if (comp.isRepeatedPattern) {
      repeatedPatternTests.push(type);
    }
  }

  const unfavorableTestsCount = relevantChangesCount + mildVariationsCount;

  // Determine overall Cognitive Dimension state (A: habitual, B: mild_variation, C: relevant_change, D: insufficient)
  let status: BaselineComparisonStatus;
  if (recentEvaluatedTypes.length === 0) {
    status = 'insufficient';
  } else if (testsWithBaselineCount === 0 && !elevatedSleepiness) {
    status = 'insufficient';
  } else if (
    highSleepinessAlert ||
    relevantChangesCount >= 2 ||
    (relevantChangesCount >= 1 && (elevatedSubjective || repeatedPatternTests.length >= 1))
  ) {
    status = 'relevant_change';
  } else if (
    relevantChangesCount === 1 ||
    mildVariationsCount >= 1 ||
    elevatedSleepiness
  ) {
    status = 'mild_variation';
  } else {
    status = 'habitual';
  }

  // Contextual prudent recommendations matching the 4 domain scenarios + safety rule
  const pvtComp = comparisonsByTest.pvt;
  const stroopComp = comparisonsByTest.stroop;
  const pvtDeteriorated =
    pvtComp !== undefined &&
    (pvtComp.status === 'relevant_change' || pvtComp.status === 'mild_variation');
  const stroopDeteriorated =
    stroopComp !== undefined &&
    (stroopComp.status === 'relevant_change' || stroopComp.status === 'mild_variation');
  const otherObjectiveStable = objectiveTypes
    .filter((t) => t !== 'stroop')
    .every((t) => comparisonsByTest[t]?.status === 'habitual');

  let headline = 'Evaluación cognitiva insuficiente';
  let explanation =
    'Aún no hay evaluaciones recientes o una referencia personal consolidada (mínimo 3 sesiones válidas por prueba) para valorar cambios en tu rendimiento cognitivo.';
  let recommendationTitle = 'Completa pruebas para construir tu referencia personal';
  let recommendationDetail =
    'Realiza evaluaciones en distintas sesiones (preferiblemente cuando te sientas descansado) para establecer tu rendimiento habitual sin depender de promedios universales.';
  let priorityBreakSuggested = false;
  let experimentalScoreDelta = 0;

  if (highSleepinessAlert) {
    // High KSS (>= 8) safety priority
    headline = 'Somnolencia subjetiva muy elevada';
    explanation = `Has registrado un nivel ${latestKssScore}/9 en la escala Karolinska. Una somnolencia tan elevada es una señal prioritaria con independencia de las demás pruebas.`;
    recommendationTitle = 'Interrumpe tareas de atención sostenida y descansa';
    recommendationDetail =
      'Conviene detener temporalmente las actividades que exijan atención sostenida y realizar un descanso reparador. PAUSA no debe utilizarse para decidir si estás en condiciones de conducir u operar maquinaria.';
    priorityBreakSuggested = true;
    experimentalScoreDelta = 18;
  } else if (unfavorableTestsCount >= 2 && elevatedSubjective) {
    // Caso 3: Multiple unfavorable tests + elevated subjective tiredness/sleepiness
    headline = 'Cambios relevantes en varias pruebas y cansancio percibido';
    explanation =
      'Se detectan variaciones desfavorables en más de una prueba respecto a tu referencia personal junto con una percepción elevada de cansancio o somnolencia.';
    recommendationTitle = 'Se recomienda un descanso prioritario';
    recommendationDetail =
      'Realiza una pausa de 10 a 15 minutos lejos de la pantalla antes de continuar. Tras descansar, puedes repetir una prueba breve para comprobar cómo evoluciona tu estado.';
    priorityBreakSuggested = true;
    experimentalScoreDelta = 15;
  } else if (pvtDeteriorated && elevatedSleepiness) {
    // Caso 1: PVT deteriorated vs baseline + high sleepiness
    headline = 'Reacción más lenta y somnolencia elevada';
    explanation =
      'Tu tiempo de reacción en el test PVT se ha ralentizado respecto a tu referencia personal y además informas un nivel elevado de somnolencia en la escala Karolinska.';
    recommendationTitle = 'Realiza una pausa y vuelve a evaluar después';
    recommendationDetail =
      'Tómate un descanso breve lejos de la pantalla (5 a 10 minutos), hidrátate y vuelve a realizar una evaluación corta al regresar para comprobar tu recuperación.';
    priorityBreakSuggested = true;
    experimentalScoreDelta = 12;
  } else if (stroopDeteriorated && otherObjectiveStable && objectiveTypes.length >= 2) {
    // Caso 2: Stroop lower than habitual while other tests remain stable
    headline = 'Variación localizada en el test Stroop';
    explanation =
      'El rendimiento en el test Stroop ha sido inferior a tu referencia habitual, pero las demás pruebas cognitivas realizadas se mantienen estables. Un resultado aislado puede deberse a distracción puntual o carga mental momentánea.';
    recommendationTitle = 'Advertencia informativa: reevalúa más adelante';
    recommendationDetail =
      'No es concluyente de fatiga general. Haz una micropausa breve si lo necesitas y repite la evaluación más adelante para confirmar si la variación se mantiene.';
    priorityBreakSuggested = false;
    experimentalScoreDelta = 4;
  } else if (status === 'relevant_change') {
    headline = 'Cambios relevantes respecto a tu referencia personal';
    explanation =
      repeatedPatternTests.length > 0
        ? 'Se ha observado un patrón repetido de menor rendimiento respecto a tu mediana habitual en las evaluaciones recientes.'
        : 'Se detectan cambios notables respecto a tu referencia personal. Conviene considerar pausas y verificar si se debe a distracción, entorno o cansancio acumulado.';
    recommendationTitle = 'Considera una pausa de recuperación';
    recommendationDetail =
      'Un descanso breve de 5 a 10 minutos puede ayudarte a estabilizar atención y velocidad de respuesta. Recuerda que estas pruebas son orientativas y no un diagnóstico médico.';
    priorityBreakSuggested = true;
    experimentalScoreDelta = 10;
  } else if (status === 'mild_variation') {
    headline = 'Variaciones leves respecto a tu rendimiento habitual';
    explanation =
      'Alguna prueba reciente o la escala de somnolencia muestra una desviación leve respecto a tu referencia personal. Una variación aislada no implica necesariamente fatiga.';
    recommendationTitle = 'Mantén atención a tus señales y planifica una micropausa';
    recommendationDetail =
      'Si notas esfuerzo para concentrarte, realiza una micropausa de 2 a 3 minutos o repite una evaluación más tarde para observar la tendencia.';
    priorityBreakSuggested = false;
    experimentalScoreDelta = 5;
  } else if (status === 'habitual') {
    // Caso 4: Normal vs baseline — never claim user is "fatigue-free"
    headline = 'Rendimiento habitual en las pruebas realizadas';
    explanation =
      'No se observan cambios relevantes respecto a tu referencia personal en las pruebas completadas recientemente. Esto no garantiza ausencia de fatiga, ya que factores subjetivos o físicos pueden no reflejarse en pruebas breves.';
    recommendationTitle = 'Mantén tus hábitos saludables de descanso';
    recommendationDetail =
      'Continúa respetando pausas periódicas y escucha tu sensación subjetiva de cansancio.';
    priorityBreakSuggested = false;
    experimentalScoreDelta = 0;
  }

  return {
    status,
    evaluatedTestsCount: recentEvaluatedTypes.length,
    testsWithBaselineCount,
    unfavorableTestsCount,
    repeatedPatternTests,
    latestByTest,
    comparisonsByTest,
    latestKssScore,
    latestKssTimestamp,
    headline,
    explanation,
    recommendationTitle,
    recommendationDetail,
    priorityBreakSuggested,
    highSleepinessAlert,
    experimentalScoreDelta,
    updatedAt: now,
  };
}
