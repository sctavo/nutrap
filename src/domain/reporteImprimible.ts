/**
 * Reporte de adherencia en PDF (caso de uso "Generar Reportes PDF").
 *
 * Arma un documento HTML con fondo blanco, pensado para imprimir. El portal lo
 * abre con el diálogo de impresión del navegador, donde se elige
 * "Guardar como PDF". Así no se necesita una librería de PDF ni un servidor.
 */
import type { ResumenCohorte, PuntoTendencia, CumplimientoMacros } from './reportes';
import { ESTADOS } from './reportes';
import { calcularImc } from './expediente';

export interface FilaPaciente {
  nombre: string;
  estado: string;
  adherencia: number;
  caloriasObjetivo: number;
  peso: number;
  altura: number;
  fechaUltimoRegistro?: string;
}

export interface DatosReporte {
  profesional: string;
  /** yyyy-MM-dd */
  fecha: string;
  resumen: ResumenCohorte;
  tendencia: PuntoTendencia[];
  macros: CumplimientoMacros | null;
  pacientes: FilaPaciente[];
}

/** Evita que un nombre con < o & rompa el documento */
export const escapar = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fechaCl = (f: string) => f.split('-').reverse().join('-');
const coma = (n: number) => String(n).replace('.', ',');

const colorAdherencia = (pct: number) => (pct >= 80 ? '#4c7a00' : pct >= 60 ? '#b58900' : '#c62828');

export function armarReporteHtml(d: DatosReporte): string {
  const { resumen: r } = d;
  const barras = d.tendencia
    .map(t => {
      const alto = t.promedio === null ? 2 : Math.max(4, t.promedio);
      const color = t.promedio === null ? '#ddd' : colorAdherencia(t.promedio);
      return `<div class="col"><span>${t.promedio ?? ''}</span><div class="barra" style="height:${alto}px;background:${color}"></div><small>${Number(t.fecha.slice(8))}</small></div>`;
    })
    .join('');

  const estados = ESTADOS.map(e => `<tr><td>${e}</td><td class="num">${r.porEstado[e]}</td></tr>`).join('');

  const macros = d.macros
    ? (
        [
          ['Proteína', d.macros.proteina],
          ['Carbohidratos', d.macros.carbohidratos],
          ['Grasas', d.macros.grasas],
        ] as const
      )
        .map(
          ([n, m]) =>
            `<tr><td>${n}</td><td class="num">${m.consumidoG} g</td><td class="num">${m.metaG} g</td><td class="num">${m.pct} %</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="4">Sin registros en los últimos 7 días.</td></tr>';

  const filas = [...d.pacientes]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    .map(p => {
      const imc = calcularImc(p.peso, p.altura);
      const adh = p.estado === 'Onboarding' ? 'Sin datos' : `${p.adherencia} %`;
      return `<tr><td>${escapar(p.nombre)}</td><td>${escapar(p.estado)}</td><td class="num">${adh}</td><td class="num">${p.caloriasObjetivo} kcal</td><td class="num">${p.peso ? `${coma(p.peso)} kg` : '—'}</td><td class="num">${imc ? coma(imc) : '—'}</td><td class="num">${p.fechaUltimoRegistro ? fechaCl(p.fechaUltimoRegistro) : '—'}</td></tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<title>Reporte de adherencia Nutrap ${fechaCl(d.fecha)}</title>
<style>
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 32px; font-size: 12px; }
  h1 { font-size: 22px; margin: 0; letter-spacing: 1px; }
  h2 { font-size: 13px; letter-spacing: 1px; border-bottom: 2px solid #111; padding-bottom: 4px; margin-top: 24px; }
  .marca { display: inline-block; background: #111; color: #d4ff00; font-weight: 900; padding: 4px 10px; letter-spacing: 3px; margin-bottom: 8px; }
  .sub { color: #555; margin: 4px 0 0; }
  .kpis { display: flex; gap: 10px; margin-top: 16px; }
  .kpi { flex: 1; border: 1px solid #ccc; border-radius: 6px; padding: 10px; }
  .kpi b { display: block; font-size: 20px; margin-top: 4px; }
  .grafico { display: flex; align-items: flex-end; gap: 6px; height: 130px; border-bottom: 1px solid #999; padding-top: 10px; }
  .col { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 2px; }
  .col span { font-size: 9px; color: #333; }
  .col small { font-size: 9px; color: #555; margin-top: 2px; }
  .barra { width: 100%; border-radius: 2px 2px 0 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #ddd; }
  th { font-size: 10px; letter-spacing: 0.5px; color: #555; }
  .num { text-align: right; }
  .dos { display: flex; gap: 24px; }
  .dos > div { flex: 1; }
  .pie { margin-top: 28px; color: #777; font-size: 10px; }
  @page { margin: 14mm; }
  @media print { body { margin: 0; } }
</style></head>
<body>
  <div class="marca">NUTRAP</div>
  <h1>REPORTE DE ADHERENCIA DE LA COHORTE</h1>
  <p class="sub">Nutricionista: ${escapar(d.profesional)} · Generado el ${fechaCl(d.fecha)}</p>

  <div class="kpis">
    <div class="kpi">Pacientes activos<b>${r.total}</b></div>
    <div class="kpi">Adherencia promedio<b>${r.adherenciaPromedio === null ? '—' : `${r.adherenciaPromedio} %`}</b></div>
    <div class="kpi">En alerta<b>${r.enAlerta}</b></div>
    <div class="kpi">Registraron hoy<b>${r.registraronHoy} / ${r.total}</b></div>
  </div>

  <h2>ADHERENCIA DIARIA (ÚLTIMOS ${d.tendencia.length} DÍAS)</h2>
  <div class="grafico">${barras}</div>
  <p class="sub">Promedio de los pacientes que registraron alimentos cada día (cada uno con tope de 100 %). Verde ≥ 80 %, amarillo ≥ 60 %, rojo bajo 60 %.</p>

  <div class="dos">
    <div>
      <h2>PACIENTES POR ESTADO</h2>
      <table><tr><th>Estado</th><th class="num">Pacientes</th></tr>${estados}</table>
    </div>
    <div>
      <h2>CUMPLIMIENTO DE MACROS (7 DÍAS)</h2>
      <table><tr><th>Macro</th><th class="num">Consumo/día</th><th class="num">Meta</th><th class="num">%</th></tr>${macros}</table>
    </div>
  </div>

  <h2>DETALLE POR PACIENTE</h2>
  <table>
    <tr><th>Paciente</th><th>Estado</th><th class="num">Adherencia</th><th class="num">Meta</th><th class="num">Peso</th><th class="num">IMC</th><th class="num">Último registro</th></tr>
    ${filas || '<tr><td colspan="7">Sin pacientes asociados.</td></tr>'}
  </table>

  <p class="pie">Documento generado por Nutrap a partir de los registros diarios de los pacientes. La adherencia compara las calorías consumidas con la meta del plan activo.</p>
</body></html>`;
}
