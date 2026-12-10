/**
 * Máquina de estados de adherencia — HU-2.02
 * Casos: TC-FUNC-09 (Óptimo → Riesgo) y TC-FUNC-10 (escalamiento y recuperación)
 */
import {
  adherenciaDiaria,
  evaluarAdherencia,
  promedioAdherencia,
  serieDiaria,
  inicioEvaluacion,
  type DiaAdherencia,
  type EstadoAdherencia,
} from '../../src/domain/adherencia';

const META = 2000;

/** Construye días consecutivos desde el 1-dic-2026 con los porcentajes dados (null = sin registros) */
const dias = (...pcts: (number | null)[]): DiaAdherencia[] =>
  pcts.map((pct, i) => ({ fecha: `2026-12-${String(i + 1).padStart(2, '0')}`, pct }));

describe('adherenciaDiaria (Apéndice A: consumidas / meta × 100)', () => {
  test.each([
    [1380, 69],
    [1400, 70],
    [900, 45],
    [1700, 85],
    [1600, 80],
    [2000, 100],
    [2500, 125],
    [0, 0],
  ])('%i kcal de %i → %i %%', (kcal, esperado) => {
    expect(adherenciaDiaria(kcal, META)).toBe(esperado);
  });
  it('con meta 0 devuelve 0 (sin dividir por cero)', () => {
    expect(adherenciaDiaria(500, 0)).toBe(0);
  });
});

describe('TC-FUNC-09 · Óptimo → Riesgo (< 70 % durante 3 días)', () => {
  test.each<[string, (number | null)[], EstadoAdherencia]>([
    ['A: 69, 69, 69 → Riesgo', [69, 69, 69], 'Riesgo'],
    ['B: 69, 69 → sigue Óptimo (2 días no bastan)', [69, 69], 'Óptimo'],
    ['C: 69, 70, 69 → sigue Óptimo (70 % exacto no es "bajo 70 %")', [69, 70, 69], 'Óptimo'],
    ['D: 69, 69, 85, 69 → sigue Óptimo (los días deben ser continuos)', [69, 69, 85, 69], 'Óptimo'],
    ['69, 69, (sin registro), 69 → sigue Óptimo (un día sin registro corta la racha)', [69, 69, null, 69], 'Óptimo'],
  ])('%s', (_nombre, pcts, esperado) => {
    expect(evaluarAdherencia(dias(...pcts), 'Óptimo').estado).toBe(esperado);
  });

  it('registra la transición con fecha y los valores que la originaron', () => {
    const { transiciones } = evaluarAdherencia(dias(90, 69, 69, 69), 'Óptimo');
    expect(transiciones).toEqual([
      expect.objectContaining({ fecha: '2026-12-04', de: 'Óptimo', a: 'Riesgo', adherencias: [69, 69, 69] }),
    ]);
  });
});

describe('TC-FUNC-10 · Riesgo → Crítico → Intervención Requerida (< 50 % durante 5 días)', () => {
  it('con 4 días bajo 50 % sigue en Riesgo', () => {
    expect(evaluarAdherencia(dias(45, 45, 45, 45), 'Riesgo').estado).toBe('Riesgo');
  });

  it('con 5 días bajo 50 % pasa a Crítico y escala a Intervención Requerida una sola vez', () => {
    const { estado, transiciones } = evaluarAdherencia(dias(45, 45, 45, 45, 45, 45, 45), 'Riesgo');
    expect(estado).toBe('Intervención Requerida');
    expect(transiciones.map(t => `${t.de}→${t.a}`)).toEqual(['Riesgo→Crítico', 'Crítico→Intervención Requerida']);
    expect(transiciones[0].adherencias).toEqual([45, 45, 45, 45, 45]);
  });

  it('desde Óptimo, 5 días bajo 50 % pasan primero por Riesgo (día 3) y luego escalan (día 5)', () => {
    const { transiciones } = evaluarAdherencia(dias(45, 45, 45, 45, 45), 'Óptimo');
    expect(transiciones.map(t => [t.fecha, t.a])).toEqual([
      ['2026-12-03', 'Riesgo'],
      ['2026-12-05', 'Crítico'],
      ['2026-12-05', 'Intervención Requerida'],
    ]);
  });

  it('49,9 % cuenta como bajo 50 %; 50,0 % no', () => {
    expect(evaluarAdherencia(dias(49.9, 49.9, 49.9, 49.9, 49.9), 'Riesgo').estado).toBe('Intervención Requerida');
    expect(evaluarAdherencia(dias(49.9, 49.9, 49.9, 49.9, 50), 'Riesgo').estado).toBe('Riesgo');
  });
});

describe('TC-FUNC-10 · Recuperación (> 80 % durante 3 días)', () => {
  test.each<[EstadoAdherencia, number[], EstadoAdherencia]>([
    ['Riesgo', [85, 85, 85], 'Óptimo'],
    ['Riesgo', [80, 80, 80], 'Riesgo'], // 80 % exacto no alcanza
    ['Riesgo', [85, 85], 'Riesgo'],
    ['Crítico', [85, 85, 85], 'Óptimo'],
    ['Intervención Requerida', [90, 95, 100], 'Óptimo'],
  ])('%s con %j → %s', (inicial, pcts, esperado) => {
    expect(evaluarAdherencia(dias(...pcts), inicial).estado).toBe(esperado);
  });
});

describe('Onboarding e idempotencia', () => {
  it('Onboarding pasa a Óptimo con el primer día con registros', () => {
    const r = evaluarAdherencia(dias(null, null, 95), 'Onboarding');
    expect(r.estado).toBe('Óptimo');
    expect(r.transiciones[0]).toEqual(expect.objectContaining({ de: 'Onboarding', a: 'Óptimo', fecha: '2026-12-03' }));
  });
  it('sin días con registros sigue en Onboarding', () => {
    expect(evaluarAdherencia(dias(null, null), 'Onboarding').estado).toBe('Onboarding');
  });
  it('evaluar dos veces la misma serie da el mismo resultado (TC-INTEG-08)', () => {
    const serie = dias(90, 60, 60, 60, 40, 40, 40, 40, 40, 85, 85, 85);
    expect(evaluarAdherencia(serie, 'Óptimo')).toEqual(evaluarAdherencia(serie, 'Óptimo'));
  });
  it('el orden de entrada no importa (se ordena por fecha)', () => {
    const serie = dias(69, 69, 69);
    expect(evaluarAdherencia([...serie].reverse(), 'Óptimo').estado).toBe('Riesgo');
  });
});

describe('promedioAdherencia (porcentaje del portal)', () => {
  it('promedia los últimos 7 días con registro y topa cada día en 100 %', () => {
    expect(promedioAdherencia(dias(10, 10, 100, 100, 100, 100, 100, 150, 50))).toBe(93); // últimos 7: 100×5, 150→100, 50 = 650/7
  });
  it('ignora días sin registro y devuelve null si no hay datos', () => {
    expect(promedioAdherencia(dias(null, 80, null))).toBe(80);
    expect(promedioAdherencia(dias(null, null))).toBeNull();
  });
});

describe('serieDiaria', () => {
  it('rellena los días faltantes y los días sin alimentos con null', () => {
    const serie = serieDiaria(
      [
        { fecha: '2026-12-01', totalCalorias: 1000, registros: [{}] },
        { fecha: '2026-12-03', totalCalorias: 0, registros: [] }, // solo agua o peso
      ],
      '2026-11-30',
      '2026-12-03',
      META,
    );
    expect(serie).toEqual([
      { fecha: '2026-11-30', pct: null },
      { fecha: '2026-12-01', pct: 50 },
      { fecha: '2026-12-02', pct: null },
      { fecha: '2026-12-03', pct: null },
    ]);
  });
  it('cruza el cambio de mes sin saltarse ni repetir días', () => {
    expect(serieDiaria([], '2026-11-29', '2026-12-02', META).map(d => d.fecha)).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });
});

describe('inicioEvaluacion', () => {
  it('usa el reinicio de métricas si es reciente', () => {
    expect(inicioEvaluacion('2026-12-01', '2026-12-06')).toBe('2026-12-01');
  });
  it('limita la ventana a 60 días', () => {
    expect(inicioEvaluacion('2026-01-01', '2026-12-06')).toBe('2026-10-08');
    expect(inicioEvaluacion(undefined, '2026-12-06')).toBe('2026-10-08');
  });
});
