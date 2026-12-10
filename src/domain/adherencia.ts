/**
 * src/domain/adherencia.ts — Máquina de estados de adherencia (HU-2.02)
 * ──────────────────────────────────────────────────────────────────────
 * Lógica pura, sin Firebase ni React. La usan la app (al registrar comida),
 * el portal (al abrirse) y la Cloud Function programada calcularAdherencia.
 * Como siempre recalcula desde el inicio del período, el resultado es
 * idempotente: ejecutarla dos veces da lo mismo (TC-INTEG-08).
 *
 * Fórmula diaria (Plan de Pruebas, Apéndice A, supuesto a confirmar):
 *     adherencia del día = kcal consumidas / kcal meta × 100
 *
 * Transiciones (días CONSECUTIVOS con registro):
 *   Óptimo  → Riesgo                          : < 70 % durante 3 días
 *   Óptimo/Riesgo → Crítico → Intervención Req.: < 50 % durante 5 días
 *   Riesgo/Crítico/Intervención → Óptimo       : > 80 % durante 3 días
 *   Onboarding → Óptimo                        : primer día completo con registros
 *
 * Los umbrales son estrictos: 70,0 % no es "bajo 70 %" y 80,0 % no es "sobre 80 %".
 * Supuesto propio (a confirmar con el equipo): un día SIN registros rompe las
 * rachas (no cuenta como 0 %), para no escalar a un paciente que solo olvidó
 * registrar; la falta de registros se alerta aparte (48 h sin registros).
 */

export type EstadoAdherencia = 'Onboarding' | 'Óptimo' | 'Riesgo' | 'Crítico' | 'Intervención Requerida';

export const UMBRAL_RIESGO = 70;
export const DIAS_RIESGO = 3;
export const UMBRAL_CRITICO = 50;
export const DIAS_CRITICO = 5;
export const UMBRAL_RECUPERACION = 80;
export const DIAS_RECUPERACION = 3;
export const DIAS_PROMEDIO = 7;

/** Adherencia de un día; `pct` es null si ese día no hubo registros */
export interface DiaAdherencia {
  fecha: string; // yyyy-MM-dd
  pct: number | null;
}

export interface Transicion {
  fecha: string;
  de: EstadoAdherencia;
  a: EstadoAdherencia;
  motivo: string;
  adherencias: number[]; // valores que originaron la transición
}

export interface ResultadoAdherencia {
  estado: EstadoAdherencia;
  transiciones: Transicion[];
}

/** kcal consumidas / meta × 100, con 1 decimal */
export function adherenciaDiaria(kcal: number, metaKcal: number): number {
  if (metaKcal <= 0) return 0;
  return Math.round((kcal / metaKcal) * 1000) / 10;
}

/** Recorre los días en orden y aplica las transiciones de la HU-2.02 */
export function evaluarAdherencia(
  dias: DiaAdherencia[],
  estadoInicial: EstadoAdherencia = 'Óptimo',
): ResultadoAdherencia {
  let estado = estadoInicial;
  const transiciones: Transicion[] = [];
  let racha: number[] = []; // días consecutivos con registro (valores pct)

  const pasar = (fecha: string, a: EstadoAdherencia, motivo: string, adherencias: number[]) => {
    transiciones.push({ fecha, de: estado, a, motivo, adherencias });
    estado = a;
  };

  /** Cuántos de los últimos días consecutivos cumplen la condición */
  const ultimos = (cond: (p: number) => boolean) => {
    let n = 0;
    for (let i = racha.length - 1; i >= 0 && cond(racha[i]); i--) n++;
    return n;
  };

  for (const { fecha, pct } of [...dias].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    if (pct === null) {
      racha = [];
      continue;
    }
    racha.push(pct);

    if (estado === 'Onboarding') {
      pasar(fecha, 'Óptimo', 'Primer día completo con registros', [pct]);
    }

    const bajo50 = ultimos(p => p < UMBRAL_CRITICO);
    const bajo70 = ultimos(p => p < UMBRAL_RIESGO);
    const sobre80 = ultimos(p => p > UMBRAL_RECUPERACION);

    if ((estado === 'Óptimo' || estado === 'Riesgo') && bajo50 >= DIAS_CRITICO) {
      const valores = racha.slice(-DIAS_CRITICO);
      if (estado === 'Óptimo')
        pasar(
          fecha,
          'Riesgo',
          `Adherencia bajo ${UMBRAL_RIESGO} % durante ${DIAS_RIESGO} días`,
          valores.slice(-DIAS_RIESGO),
        );
      pasar(fecha, 'Crítico', `Adherencia bajo ${UMBRAL_CRITICO} % durante ${DIAS_CRITICO} días`, valores);
      pasar(fecha, 'Intervención Requerida', 'Escalamiento automático: el nutricionista debe ajustar el plan', valores);
    } else if (estado === 'Óptimo' && bajo70 >= DIAS_RIESGO) {
      pasar(
        fecha,
        'Riesgo',
        `Adherencia bajo ${UMBRAL_RIESGO} % durante ${DIAS_RIESGO} días`,
        racha.slice(-DIAS_RIESGO),
      );
    } else if (
      (estado === 'Riesgo' || estado === 'Crítico' || estado === 'Intervención Requerida') &&
      sobre80 >= DIAS_RECUPERACION
    ) {
      pasar(
        fecha,
        'Óptimo',
        `Adherencia sobre ${UMBRAL_RECUPERACION} % durante ${DIAS_RECUPERACION} días`,
        racha.slice(-DIAS_RECUPERACION),
      );
    }
  }

  return { estado, transiciones };
}

/**
 * Porcentaje que se muestra en el portal: promedio de los últimos 7 días con
 * registro, topando cada día en 100 % (comer de más no "compensa" otro día).
 * null si no hay días con registro.
 */
export function promedioAdherencia(dias: DiaAdherencia[]): number | null {
  const conDato = dias
    .filter(d => d.pct !== null)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .slice(-DIAS_PROMEDIO);
  if (conDato.length === 0) return null;
  return Math.round(conDato.reduce((s, d) => s + Math.min(100, d.pct as number), 0) / conDato.length);
}

// ─── Preparación de datos (compartida por app y Cloud Function) ─────────────

const sumarDias = (f: string, n: number) =>
  new Date(Date.parse(f + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Arma la serie diaria continua entre `desde` y `hasta` (inclusive) a partir
 * de los documentos de consumo. Los días sin documento o sin alimentos quedan
 * con pct = null.
 */
export function serieDiaria(
  consumos: { fecha: string; totalCalorias?: number; registros?: unknown[] }[],
  desde: string,
  hasta: string,
  metaKcal: number,
): DiaAdherencia[] {
  const porFecha = new Map(consumos.map(c => [c.fecha, c]));
  const dias: DiaAdherencia[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const c = porFecha.get(f);
    const conAlimentos = c && (c.registros?.length ?? 0) > 0;
    dias.push({ fecha: f, pct: conAlimentos ? adherenciaDiaria(c!.totalCalorias ?? 0, metaKcal) : null });
  }
  return dias;
}

/** Máximo de días hacia atrás que se evalúan (acota lecturas) */
export const VENTANA_MAX_DIAS = 60;

/** Fecha inicial de evaluación: la más reciente entre el reinicio de métricas y hace 60 días */
export function inicioEvaluacion(metricasDesde: string | undefined, ayer: string): string {
  const limite = sumarDias(ayer, -(VENTANA_MAX_DIAS - 1));
  return metricasDesde && metricasDesde > limite ? metricasDesde : limite;
}
