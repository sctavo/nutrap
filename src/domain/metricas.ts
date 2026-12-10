/**
 * Instrumentación (semana 15 del ramo · TC-NF-01): resumen estadístico de
 * los tiempos medidos en la app. Lógica pura, sin dependencias.
 */

export interface Muestra {
  ms: number;
  ok: boolean;
}

export interface ResumenMetrica {
  /** Mediciones totales (exitosas y fallidas) */
  n: number;
  errores: number;
  /** Percentiles y promedio solo de las mediciones exitosas, en ms (null si no hay) */
  p50: number | null;
  p95: number | null;
  max: number | null;
  promedio: number | null;
}

/** Percentil por el método "nearest-rank" (p entre 0 y 100) sobre valores ya ordenados */
export function percentil(ordenados: number[], p: number): number | null {
  if (!ordenados.length) return null;
  const rango = Math.ceil((p / 100) * ordenados.length);
  return ordenados[Math.min(ordenados.length, Math.max(1, rango)) - 1];
}

export function resumir(muestras: Muestra[]): ResumenMetrica {
  const ok = muestras
    .filter(m => m.ok)
    .map(m => m.ms)
    .sort((a, b) => a - b);
  return {
    n: muestras.length,
    errores: muestras.length - ok.length,
    p50: percentil(ok, 50),
    p95: percentil(ok, 95),
    max: ok.length ? ok[ok.length - 1] : null,
    promedio: ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null,
  };
}

/** "850 ms" · "1,2 s" */
export function formatoMs(ms: number | null): string {
  if (ms === null) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
}
