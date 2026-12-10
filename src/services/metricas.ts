/**
 * Registro de métricas de rendimiento de la sesión (en memoria).
 *
 * Uso: `await medir('consulta_producto', () => FoodRepository.getByBarcode(code))`
 * Cada medición se imprime en la consola de Metro ("[métrica] …") y queda
 * disponible en AJUSTES → RENDIMIENTO para mostrarla en la demo.
 */
import { resumir, type Muestra, type ResumenMetrica } from '../domain/metricas';

export const METRICAS = {
  consulta_producto: 'Consulta de producto (caché → catálogo → Open Food Facts)',
  guardado_registro: 'Guardado de alimento en Firestore',
  escaneo_a_registro: 'Escaneo completo: código leído → alimento registrado',
  guardado_agua: 'Guardado de agua en Firestore',
} as const;

export type NombreMetrica = keyof typeof METRICAS;

/** Se guardan las últimas 200 mediciones de cada métrica */
const MAX_MUESTRAS = 200;
const muestras = new Map<NombreMetrica, Muestra[]>();
const oyentes = new Set<() => void>();

const ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function registrarMetrica(nombre: NombreMetrica, ms: number, ok = true): void {
  const lista = muestras.get(nombre) ?? [];
  lista.push({ ms, ok });
  if (lista.length > MAX_MUESTRAS) lista.shift();
  muestras.set(nombre, lista);
  console.log(`[métrica] ${nombre} ${Math.round(ms)} ms${ok ? '' : ' (error)'}`);
  oyentes.forEach(f => f());
}

/** Mide cuánto tarda `fn`; si lanza un error, se registra como fallida y el error se propaga */
export async function medir<T>(nombre: NombreMetrica, fn: () => Promise<T>): Promise<T> {
  const inicio = ahora();
  try {
    const r = await fn();
    registrarMetrica(nombre, ahora() - inicio, true);
    return r;
  } catch (e) {
    registrarMetrica(nombre, ahora() - inicio, false);
    throw e;
  }
}

export function resumenMetricas(): { nombre: NombreMetrica; descripcion: string; resumen: ResumenMetrica }[] {
  return (Object.keys(METRICAS) as NombreMetrica[]).map(nombre => ({
    nombre,
    descripcion: METRICAS[nombre],
    resumen: resumir(muestras.get(nombre) ?? []),
  }));
}

/** Avisa cada vez que se registra una medición (devuelve la función para desuscribirse) */
export function escucharMetricas(f: () => void): () => void {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
}
