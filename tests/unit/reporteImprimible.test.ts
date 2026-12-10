/**
 * Reporte de adherencia imprimible (Generar Reportes PDF)
 */
import { armarReporteHtml, escapar, type DatosReporte } from '../../src/domain/reporteImprimible';
import { resumenCohorte } from '../../src/domain/reportes';

const pacientes = [
  {
    nombre: 'Sofía Pérez',
    estado: 'Riesgo' as const,
    adherencia: 64,
    caloriasObjetivo: 1800,
    peso: 62,
    altura: 165,
    fechaUltimoRegistro: '2026-12-09',
  },
  { nombre: 'Ana <script>', estado: 'Onboarding' as const, adherencia: 0, caloriasObjetivo: 2000, peso: 0, altura: 0 },
];

const datos: DatosReporte = {
  profesional: 'Luis Silvestre',
  fecha: '2026-12-10',
  resumen: resumenCohorte(pacientes, '2026-12-10'),
  tendencia: [
    { fecha: '2026-12-09', promedio: 64, pacientes: 1 },
    { fecha: '2026-12-10', promedio: null, pacientes: 0 },
  ],
  macros: null,
  pacientes,
};

describe('armarReporteHtml', () => {
  const html = armarReporteHtml(datos);

  test('incluye encabezado, profesional y fecha en formato chileno', () => {
    expect(html).toContain('REPORTE DE ADHERENCIA DE LA COHORTE');
    expect(html).toContain('Nutricionista: Luis Silvestre');
    expect(html).toContain('Generado el 10-12-2026');
  });

  test('muestra los indicadores reales de la cohorte', () => {
    expect(html).toContain('Pacientes activos<b>2</b>');
    expect(html).toContain('Adherencia promedio<b>64 %</b>');
    expect(html).toContain('En alerta<b>1</b>');
  });

  test('detalle por paciente con IMC y "Sin datos" en Onboarding', () => {
    expect(html).toContain('<td>Sofía Pérez</td><td>Riesgo</td><td class="num">64 %</td>');
    expect(html).toContain('22,8'); // 62 / 1,65²
    expect(html).toContain('Sin datos');
  });

  test('escapa los nombres para no romper el documento', () => {
    expect(html).not.toContain('<script>');
    expect(html).toContain('Ana &lt;script&gt;');
    expect(escapar('a & "b"')).toBe('a &amp; &quot;b&quot;');
  });

  test('sin registros de macros lo dice en vez de inventar', () => {
    expect(html).toContain('Sin registros en los últimos 7 días.');
  });
});
