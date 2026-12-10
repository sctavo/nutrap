/**
 * src/domain/reglasPlan.ts — Motor de Reglas Nutrap (validación de planes)
 * ─────────────────────────────────────────────────────────────────────────
 * Lógica pura, sin Firebase ni React, para poder probarla con tablas de datos
 * (Plan de Pruebas: TC-FUNC-07, TC-FUNC-08, TC-AUTO-01) y reutilizarla en el
 * servidor (Cloud Function guardarPlan, Sprint 2).
 *
 * Regla HU-2.01: la suma calórica de las comidas de un día no puede desviarse
 * más de ±5 % de la meta calórica del plan. Exactamente 5,00 % se acepta.
 */
import type { DietaSemanal } from '../types/models';

export const TOLERANCIA_DESVIACION_PCT = 5;

const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/**
 * Desviación porcentual |total − meta| / meta × 100, redondeada a 2 decimales
 * (2.101 kcal sobre 2.000 → 5,05 %; 2.100 → 5,00 %).
 */
export function desviacionPct(totalKcal: number, metaKcal: number): number {
  if (metaKcal <= 0) return Infinity;
  return Math.round((Math.abs(totalKcal - metaKcal) / metaKcal) * 100 * 100) / 100;
}

export const dentroDeTolerancia = (totalKcal: number, metaKcal: number) =>
  desviacionPct(totalKcal, metaKcal) <= TOLERANCIA_DESVIACION_PCT;

export interface DiaFueraDeTolerancia {
  dia: string; // '0'..'6'
  nombre: string; // 'lunes'
  totalKcal: number;
  desviacionPct: number;
}

/**
 * Revisa cada día de la dieta que tenga comidas. Los días sin comidas no se
 * evalúan (el nutricionista puede dejarlos vacíos).
 */
export function diasFueraDeTolerancia(dieta: DietaSemanal, metaKcal: number): DiaFueraDeTolerancia[] {
  const fuera: DiaFueraDeTolerancia[] = [];
  for (let i = 0; i < 7; i++) {
    const dia = String(i) as keyof DietaSemanal;
    const comidas = dieta[dia] ?? [];
    if (comidas.length === 0) continue;
    const total = comidas.reduce((s, c) => s + c.kcal, 0);
    const d = desviacionPct(total, metaKcal);
    if (d > TOLERANCIA_DESVIACION_PCT) fuera.push({ dia, nombre: DIAS_SEMANA[i], totalKcal: total, desviacionPct: d });
  }
  return fuera;
}

/** Formato chileno: 8,4 % · 5,05 % */
export const formatoPct = (n: number) => `${n.toLocaleString('es-CL', { maximumFractionDigits: 2 })} %`;
