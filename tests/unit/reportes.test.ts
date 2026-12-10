/**
 * Analíticas de la cohorte (pantalla REPORTES del portal)
 */
import {
  resumenCohorte,
  tendenciaCohorte,
  cumplimientoMacros,
  sumarDias,
  type SeriePaciente,
} from '../../src/domain/reportes';

const HOY = '2026-12-09';

describe('resumenCohorte', () => {
  test('sin pacientes no inventa datos', () => {
    const r = resumenCohorte([], HOY);
    expect(r).toMatchObject({ total: 0, conDatos: 0, adherenciaPromedio: null, enAlerta: 0, registraronHoy: 0 });
    expect(Object.values(r.porEstado).every(n => n === 0)).toBe(true);
  });

  test('promedia solo a quienes salieron de Onboarding y cuenta alertas', () => {
    const r = resumenCohorte(
      [
        { estado: 'Óptimo', adherencia: 90, fechaUltimoRegistro: HOY },
        { estado: 'Riesgo', adherencia: 65, fechaUltimoRegistro: '2026-12-08' },
        { estado: 'Intervención Requerida', adherencia: 40 },
        { estado: 'Onboarding', adherencia: 0, fechaUltimoRegistro: HOY },
      ],
      HOY,
    );
    expect(r.total).toBe(4);
    expect(r.conDatos).toBe(3);
    expect(r.adherenciaPromedio).toBe(65); // (90 + 65 + 40) / 3
    expect(r.enAlerta).toBe(2);
    expect(r.registraronHoy).toBe(2);
    expect(r.porEstado).toEqual({ Óptimo: 1, Riesgo: 1, Crítico: 0, 'Intervención Requerida': 1, Onboarding: 1 });
  });
});

describe('sumarDias', () => {
  test.each([
    ['2026-12-09', 1, '2026-12-10'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2026-12-09', -13, '2026-11-26'],
  ])('%s %+d → %s', (f, n, esperado) => expect(sumarDias(f, n)).toBe(esperado));
});

const serie = (consumos: SeriePaciente['consumos']): SeriePaciente => ({
  consumos,
  metaKcal: 2000,
  proteinaG: 150,
  carbohidratosG: 200,
  grasasG: 67,
});
const dia = (fecha: string, kcal: number, p = 0, c = 0, g = 0) => ({
  fecha,
  totalCalorias: kcal,
  totalProteina: p,
  totalCarbohidratos: c,
  totalGrasas: g,
  registros: [{}],
});

describe('tendenciaCohorte', () => {
  test('promedia por día, topa en 100 % e ignora días sin alimentos', () => {
    const series = [
      serie([dia('2026-12-07', 1600), dia('2026-12-08', 2600)]),
      serie([dia('2026-12-07', 1000), { fecha: '2026-12-08', totalCalorias: 0, registros: [] }]),
    ];
    const t = tendenciaCohorte(series, '2026-12-07', '2026-12-09');
    expect(t).toEqual([
      { fecha: '2026-12-07', promedio: 65, pacientes: 2 }, // (80 + 50) / 2
      { fecha: '2026-12-08', promedio: 100, pacientes: 1 }, // 130 % → 100
      { fecha: '2026-12-09', promedio: null, pacientes: 0 },
    ]);
  });
});

describe('cumplimientoMacros', () => {
  test('null si nadie tiene días con registros', () => {
    expect(cumplimientoMacros([serie([])], '2026-12-01')).toBeNull();
  });

  test('promedio diario por paciente comparado con su plan', () => {
    const r = cumplimientoMacros(
      [
        serie([dia('2026-12-07', 2000, 120, 200, 60), dia('2026-12-08', 2000, 180, 200, 80)]),
        serie([dia('2026-12-08', 1500, 75, 100, 50), dia('2026-11-20', 9999, 999, 999, 999)]), // fuera del periodo
      ],
      '2026-12-03',
    );
    expect(r).not.toBeNull();
    // proteína: (150 + 75) / 2 = 112,5 g vs 150 g → 75 %
    expect(r!.proteina).toEqual({ consumidoG: 113, metaG: 150, pct: 75 });
    // carbohidratos: (200 + 100) / 2 = 150 g vs 200 g → 75 %
    expect(r!.carbohidratos).toEqual({ consumidoG: 150, metaG: 200, pct: 75 });
    // grasas: (70 + 50) / 2 = 60 g vs 67 g → 90 %
    expect(r!.grasas).toEqual({ consumidoG: 60, metaG: 67, pct: 90 });
    expect(r!.dias).toBe(3);
  });
});
