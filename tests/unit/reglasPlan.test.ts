/**
 * Motor de Reglas Nutrap — desviación calórica ±5 % (HU-2.01)
 * Casos: TC-FUNC-07 (aprobado) y TC-FUNC-08 (rechazado), valores límite del plan
 */
import {
  desviacionPct,
  dentroDeTolerancia,
  diasFueraDeTolerancia,
  formatoPct,
  TOLERANCIA_DESVIACION_PCT,
} from '../../src/domain/reglasPlan';
import type { ComidaPlanificada, DietaSemanal } from '../../src/types/models';

const META = 2000;

describe('desviacionPct y tolerancia (meta 2.000 kcal)', () => {
  test.each([
    // suma,  desviación, ¿se acepta?
    [2064, 3.2, true], // TC-FUNC-07
    [2100, 5, true], // límite superior exacto
    [1900, 5, true], // límite inferior exacto
    [2000, 0, true],
    [2168, 8.4, false], // TC-FUNC-08
    [2101, 5.05, false], // apenas sobre el límite
    [1899, 5.05, false], // apenas bajo el límite
  ])('%i kcal → %d %% (acepta: %s)', (suma, desv, acepta) => {
    expect(desviacionPct(suma, META)).toBe(desv);
    expect(dentroDeTolerancia(suma, META)).toBe(acepta);
  });

  it('la tolerancia es 5 %', () => {
    expect(TOLERANCIA_DESVIACION_PCT).toBe(5);
  });
  it('una meta de 0 kcal nunca está dentro de tolerancia', () => {
    expect(desviacionPct(100, 0)).toBe(Infinity);
    expect(dentroDeTolerancia(100, 0)).toBe(false);
  });
});

describe('diasFueraDeTolerancia', () => {
  const comida = (kcal: number): ComidaPlanificada => ({ id: String(kcal), tipo: 'ALMUERZO', descripcion: 'x', kcal });

  it('reporta solo los días con comidas que se salen de ±5 %', () => {
    const dieta: DietaSemanal = {
      '0': [comida(1000), comida(1168)], // 2.168 → 8,4 %
      '1': [comida(2064)], // 3,2 %
      '2': [], // vacío: no se evalúa
      '4': [comida(1899)], // 5,05 %
    };
    expect(diasFueraDeTolerancia(dieta, META)).toEqual([
      { dia: '0', nombre: 'lunes', totalKcal: 2168, desviacionPct: 8.4 },
      { dia: '4', nombre: 'viernes', totalKcal: 1899, desviacionPct: 5.05 },
    ]);
  });
  it('una dieta vacía no tiene días fuera de tolerancia', () => {
    expect(diasFueraDeTolerancia({}, META)).toEqual([]);
  });
});

describe('formatoPct', () => {
  it('usa coma decimal chilena', () => {
    expect(formatoPct(8.4)).toBe('8,4 %');
    expect(formatoPct(5.05)).toBe('5,05 %');
  });
});
