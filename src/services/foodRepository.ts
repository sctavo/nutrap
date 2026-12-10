import { Alimento } from '../types/food';
import { fetchProductByBarcode } from './openFoodFactsService';
import { buscarEnCatalogoLocal } from './catalogoLocal';

// Caché en memoria para evitar peticiones repetidas a la red
const foodCache = new Map<string, Alimento>();

export const FoodRepository = {
  /**
   * Estrategia Cache-Aside en capas:
   * 1. Caché en memoria (alimentos ya consultados o ingresados a mano).
   * 2. Catálogo local (fixtures; SQLite en el Sprint 3).
   * 3. Open Food Facts (red). Si no responde, lanza CatalogoNoDisponibleError.
   * Devuelve null solo si el producto no existe en ninguna fuente.
   */
  async getByBarcode(barcode: string): Promise<Alimento | null> {
    const cleanCode = barcode.trim();

    // 1. Caché
    if (foodCache.has(cleanCode)) {
      return foodCache.get(cleanCode)!;
    }

    // 2. Catálogo local
    const local = buscarEnCatalogoLocal(cleanCode);
    if (local) {
      foodCache.set(cleanCode, local);
      return local;
    }

    // 3. Cache Miss: acudir a la red
    const alimento = await fetchProductByBarcode(cleanCode);
    if (alimento) {
      foodCache.set(cleanCode, alimento);
    }
    return alimento;
  },

  /**
   * Registro manual creado por el paciente
   */
  saveManual(alimento: Alimento): void {
    foodCache.set(alimento.id, alimento);
  }
};