/**
 * Analíticas de la cohorte (pantalla REPORTES del portal).
 *
 * Lógica pura: recibe los expedientes, los planes activos y los consumos ya
 * leídos de Firestore, y calcula los indicadores. No inventa datos: si no hay
 * registros, devuelve null para que la pantalla muestre "sin datos".
 */
import { adherenciaDiaria, type EstadoAdherencia } from './adherencia';

export const ESTADOS: EstadoAdherencia[] = ['Óptimo', 'Riesgo', 'Crítico', 'Intervención Requerida', 'Onboarding'];

export interface PacienteResumen {
  estado: EstadoAdherencia;
  adherencia: number;
  fechaUltimoRegistro?: string;
}

export interface ResumenCohorte {
  total: number;
  conDatos: number;
  /** Promedio de adherencia de quienes ya salieron de Onboarding (null si nadie) */
  adherenciaPromedio: number | null;
  enAlerta: number;
  registraronHoy: number;
  porEstado: Record<EstadoAdherencia, number>;
}

const EN_ALERTA: EstadoAdherencia[] = ['Riesgo', 'Crítico', 'Intervención Requerida'];

export function resumenCohorte(pacientes: PacienteResumen[], hoy: string): ResumenCohorte {
  const porEstado = Object.fromEntries(ESTADOS.map(e => [e, 0])) as Record<EstadoAdherencia, number>;
  pacientes.forEach(p => {
    porEstado[p.estado] = (porEstado[p.estado] ?? 0) + 1;
  });
  const conDatos = pacientes.filter(p => p.estado !== 'Onboarding');
  return {
    total: pacientes.length,
    conDatos: conDatos.length,
    adherenciaPromedio: conDatos.length
      ? Math.round(conDatos.reduce((s, p) => s + p.adherencia, 0) / conDatos.length)
      : null,
    enAlerta: pacientes.filter(p => EN_ALERTA.includes(p.estado)).length,
    registraronHoy: pacientes.filter(p => p.fechaUltimoRegistro === hoy).length,
    porEstado,
  };
}

/** Consumo de un día tal como viene de consumo/{uid}/diario/{fecha} */
export interface ConsumoDia {
  fecha: string;
  totalCalorias?: number;
  totalProteina?: number;
  totalCarbohidratos?: number;
  totalGrasas?: number;
  registros?: unknown[];
}

/** Un paciente con plan activo y sus consumos del periodo */
export interface SeriePaciente {
  consumos: ConsumoDia[];
  metaKcal: number;
  proteinaG: number;
  carbohidratosG: number;
  grasasG: number;
}

export interface PuntoTendencia {
  fecha: string;
  /** Promedio de adherencia de la cohorte ese día (cada paciente tope 100 %), null si nadie registró */
  promedio: number | null;
  /** Pacientes que registraron alimentos ese día */
  pacientes: number;
}

const conAlimentos = (c: ConsumoDia) => (c.registros?.length ?? 0) > 0;

export const sumarDias = (f: string, n: number): string => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Adherencia diaria promedio de la cohorte entre `desde` y `hasta` (incluidos) */
export function tendenciaCohorte(series: SeriePaciente[], desde: string, hasta: string): PuntoTendencia[] {
  const puntos: PuntoTendencia[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const valores: number[] = [];
    series.forEach(s => {
      const c = s.consumos.find(x => x.fecha === f);
      if (c && conAlimentos(c) && s.metaKcal > 0)
        valores.push(Math.min(100, adherenciaDiaria(c.totalCalorias ?? 0, s.metaKcal)));
    });
    puntos.push({
      fecha: f,
      promedio: valores.length ? Math.round(valores.reduce((a, b) => a + b, 0) / valores.length) : null,
      pacientes: valores.length,
    });
  }
  return puntos;
}

export interface CumplimientoMacro {
  /** Gramos promedio consumidos por día con registros */
  consumidoG: number;
  /** Gramos objetivo promedio de la cohorte */
  metaG: number;
  /** consumido / meta × 100, redondeado */
  pct: number;
}

export interface CumplimientoMacros {
  proteina: CumplimientoMacro;
  carbohidratos: CumplimientoMacro;
  grasas: CumplimientoMacro;
  /** Días-paciente con registros usados en el cálculo */
  dias: number;
}

/**
 * Cumplimiento de macronutrientes de la cohorte: por cada paciente se toma el
 * promedio diario de gramos de los días con registros (desde `desde`) y se
 * compara con su plan. Devuelve null si nadie tiene días con registros.
 */
export function cumplimientoMacros(series: SeriePaciente[], desde: string): CumplimientoMacros | null {
  const acum = { p: 0, c: 0, g: 0, mp: 0, mc: 0, mg: 0, n: 0, dias: 0 };
  series.forEach(s => {
    const dias = s.consumos.filter(c => c.fecha >= desde && conAlimentos(c));
    if (!dias.length) return;
    const prom = (k: 'totalProteina' | 'totalCarbohidratos' | 'totalGrasas') =>
      dias.reduce((a, c) => a + (c[k] ?? 0), 0) / dias.length;
    acum.p += prom('totalProteina');
    acum.c += prom('totalCarbohidratos');
    acum.g += prom('totalGrasas');
    acum.mp += s.proteinaG;
    acum.mc += s.carbohidratosG;
    acum.mg += s.grasasG;
    acum.n += 1;
    acum.dias += dias.length;
  });
  if (!acum.n) return null;
  const macro = (consumido: number, meta: number): CumplimientoMacro => ({
    consumidoG: Math.round(consumido / acum.n),
    metaG: Math.round(meta / acum.n),
    pct: meta > 0 ? Math.round((consumido / meta) * 100) : 0,
  });
  return {
    proteina: macro(acum.p, acum.mp),
    carbohidratos: macro(acum.c, acum.mc),
    grasas: macro(acum.g, acum.mg),
    dias: acum.dias,
  };
}
