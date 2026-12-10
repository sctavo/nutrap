/**
 * Instrumentación de rendimiento (TC-NF-01): percentiles y formato
 */
import { percentil, resumir, formatoMs } from '../../src/domain/metricas';

describe('percentil (nearest-rank)', () => {
  const v = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
  test.each([
    [50, 500],
    [95, 1000],
    [90, 900],
    [10, 100],
    [0, 100],
    [100, 1000],
  ])('p%d → %d', (p, esperado) => expect(percentil(v, p)).toBe(esperado));

  test('lista vacía → null', () => expect(percentil([], 50)).toBeNull());
  test('un solo valor', () => expect(percentil([42], 95)).toBe(42));
});

describe('resumir', () => {
  test('sin muestras', () => {
    expect(resumir([])).toEqual({ n: 0, errores: 0, p50: null, p95: null, max: null, promedio: null });
  });

  test('ordena, separa errores y calcula sobre las exitosas', () => {
    const r = resumir([
      { ms: 900, ok: true },
      { ms: 300, ok: true },
      { ms: 6000, ok: false },
      { ms: 600, ok: true },
    ]);
    expect(r).toEqual({ n: 4, errores: 1, p50: 600, p95: 900, max: 900, promedio: 600 });
  });
});

describe('formatoMs', () => {
  test.each([
    [null, '—'],
    [0, '0 ms'],
    [412.6, '413 ms'],
    [999, '999 ms'],
    [1000, '1,0 s'],
    [2350, '2,4 s'],
  ])('%p → %s', (ms, esperado) => expect(formatoMs(ms)).toBe(esperado));
});
