import { Alimento, OpenFoodFactsDTO } from '../types/food';

const API_BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';
const TIMEOUT_MS = 6000;          // Timeout de conexión y lectura (6 segundos)
const REINTENTOS = 2;             // Reintentos ante HTTP 5xx / 429 (TC-INTEG-07)
const ESPERA_BASE_MS = 1000;      // Backoff exponencial: 1 s, 2 s

/**
 * El catálogo externo no respondió (sin red, timeout, error del servidor o
 * respuesta ilegible). Es distinto de "producto no encontrado": la UI debe
 * decir "No se pudo consultar el catálogo" y ofrecer el ingreso manual.
 */
export class CatalogoNoDisponibleError extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = 'CatalogoNoDisponibleError';
  }
}

/** Número válido y no negativo, redondeado a 1 decimal (4,5 g se mantiene 4,5 g) */
const num = (v: unknown, decimales = 1): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  if (!isFinite(n) || n < 0) return 0;
  const f = 10 ** decimales;
  return Math.round(n * f) / f;
};

/**
 * Patrón Adapter (Mapper): Transforma el DTO volátil de la API externa
 * a la entidad limpia de dominio de Nutrap. Nunca deja pasar NaN ni undefined.
 */
export function mapDtoToAlimento(dto: OpenFoodFactsDTO): Alimento | null {
  if (dto.status !== 1 || !dto.product) {
    return null;
  }

  const p = dto.product;
  const n = p.nutriments || {};

  return {
    id: dto.code,
    nombre: p.product_name_es || p.product_name || 'Alimento sin nombre',
    calorias: num(n['energy-kcal_100g'] ?? n['energy-kcal'], 0),
    proteina: num(n.proteins_100g),
    carbohidratos: num(n.carbohydrates_100g),
    grasas: num(n.fat_100g),
    fuente: 'OpenFoodFacts',
  };
}

const esperar = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Cliente de Red: Ejecuta la llamada REST con timeout y reintentos.
 *   · Producto inexistente (HTTP 404 o status 0) → devuelve null.
 *   · HTTP 5xx / 429 → reintenta con espera exponencial (1 s, 2 s) y luego
 *     lanza CatalogoNoDisponibleError.
 *   · Timeout, sin red o JSON malformado → lanza CatalogoNoDisponibleError
 *     sin reintentar (lo más probable es que no haya conexión).
 */
export async function fetchProductByBarcode(barcode: string): Promise<Alimento | null> {
  for (let intento = 0; ; intento++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/${barcode.trim()}.json`, {
        method: 'GET',
        headers: {
          'User-Agent': 'NutrapApp - Mobile/Web - Version 1.0 (contacto: soporte@nutrap.app)',
          'Accept': 'application/json',
        },
        signal: controller.signal,
      });
    } catch (error: any) {
      throw new CatalogoNoDisponibleError(
        error?.name === 'AbortError' ? 'Timeout: Open Food Facts tardó demasiado en responder.' : 'Sin conexión con Open Food Facts.',
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (response.status === 404) return null;

    if (response.status === 429 || response.status >= 500) {
      if (intento < REINTENTOS) {
        await esperar(ESPERA_BASE_MS * 2 ** intento);
        continue;
      }
      throw new CatalogoNoDisponibleError(`Open Food Facts respondió HTTP ${response.status}.`);
    }

    if (!response.ok) {
      throw new CatalogoNoDisponibleError(`Error en servidor externo: HTTP ${response.status}`);
    }

    let data: OpenFoodFactsDTO;
    try {
      data = await response.json();
    } catch {
      throw new CatalogoNoDisponibleError('Respuesta ilegible de Open Food Facts.');
    }
    return mapDtoToAlimento(data);
  }
}
