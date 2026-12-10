/**
 * src/services/catalogoLocal.ts — Catálogo local de alimentos
 * ───────────────────────────────────────────────────────────
 * Primera capa del repositorio (antes de Open Food Facts). Por ahora es una
 * lista fija en memoria con los alimentos de prueba del plan (fixture
 * "Alimentos (EAN-13)", §3.4). En el Sprint 3 se reemplaza por SQLite
 * (expo-sqlite) para operar sin conexión (RF-03, TC-INTEG-02).
 */
import type { Alimento } from '../types/food';

const CATALOGO: Record<string, Omit<Alimento, 'id' | 'fuente'>> = {
  // TC-FUNC-01: producto presente en el catálogo local
  '7801234567894': { nombre: 'Galletas de avena 30 g', calorias: 130, proteina: 2, carbohidratos: 21, grasas: 4 },
};

export function buscarEnCatalogoLocal(codigo: string): Alimento | null {
  const a = CATALOGO[codigo.trim()];
  return a ? { ...a, id: codigo.trim(), fuente: 'CatalogoLocal' } : null;
}
