/**
 * src/domain/validarAlimento.ts — Validación del ingreso manual de alimentos
 * ───────────────────────────────────────────────────────────────────────────
 * Lógica pura (TC-FUNC-04, HU-1.02). Reglas:
 *   · Nombre obligatorio (máx. 80 caracteres).
 *   · Kcal obligatorias, número ≥ 0 y ≤ 5.000 (límite propuesto en el plan).
 *   · Macros opcionales (vacío = 0), número ≥ 0 y ≤ 1.000 g.
 *   · Se acepta coma decimal: "12,5" = 12.5. Se rechaza texto y negativos.
 *   · 0 kcal y 0 g son válidos (agua, té).
 */
export const KCAL_MAX_REGISTRO = 5000;
export const GRAMOS_MAX_MACRO = 1000;

export interface EntradaAlimento {
  nombre: string;
  kcal: string;
  proteina: string;
  carbohidratos: string;
  grasas: string;
}

export interface AlimentoValido {
  nombre: string;
  calorias: number;
  proteina: number;
  carbohidratos: number;
  grasas: number;
}

export type ErroresAlimento = Partial<Record<keyof EntradaAlimento, string>>;

/** Convierte texto a número aceptando coma decimal. Devuelve un mensaje si no es válido. */
export function leerNumero(
  texto: string,
  { obligatorio, max, unidad }: { obligatorio: boolean; max: number; unidad: string },
): number | string {
  const t = texto.trim().replace(',', '.');
  if (t === '') return obligatorio ? 'Campo obligatorio.' : 0;
  if (/^-/.test(t)) return 'No puede ser negativo.';
  if (!/^\d+(\.\d+)?$/.test(t)) return 'Debe ser un número (usa coma o punto para decimales).';
  const n = Number(t);
  if (n > max) return `Máximo ${max.toLocaleString('es-CL')} ${unidad}.`;
  return Math.round(n * 10) / 10;
}

export function validarAlimento(
  e: EntradaAlimento,
): { ok: true; valor: AlimentoValido } | { ok: false; errores: ErroresAlimento } {
  const errores: ErroresAlimento = {};
  const nombre = e.nombre.trim();
  if (!nombre) errores.nombre = 'Escribe el nombre del alimento.';
  else if (nombre.length > 80) errores.nombre = 'Máximo 80 caracteres.';

  const campos = {
    kcal: leerNumero(e.kcal, { obligatorio: true, max: KCAL_MAX_REGISTRO, unidad: 'kcal' }),
    proteina: leerNumero(e.proteina, { obligatorio: false, max: GRAMOS_MAX_MACRO, unidad: 'g' }),
    carbohidratos: leerNumero(e.carbohidratos, { obligatorio: false, max: GRAMOS_MAX_MACRO, unidad: 'g' }),
    grasas: leerNumero(e.grasas, { obligatorio: false, max: GRAMOS_MAX_MACRO, unidad: 'g' }),
  };
  (Object.keys(campos) as (keyof typeof campos)[]).forEach(k => {
    if (typeof campos[k] === 'string') errores[k] = campos[k] as string;
  });

  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      nombre,
      calorias: campos.kcal as number,
      proteina: campos.proteina as number,
      carbohidratos: campos.carbohidratos as number,
      grasas: campos.grasas as number,
    },
  };
}
