// Portal web — reportes: analíticas reales de la cohorte del profesional
import React, { useState, useEffect } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { C, styles } from '../../constants/theme';
import { Title, Card, Button, Macro, Stat } from '../../components';
import { ConsumoService, PlanService, hoy, fechaHace } from '../../services/firestoreService';
import { resumenCohorte, tendenciaCohorte, cumplimientoMacros, ESTADOS, type SeriePaciente } from '../../domain/reportes';
import type { PlanNutricional } from '../../types/models';
import { AMARILLO, ES_WEB, type ProProps } from '../shared';
import { armarReporteHtml } from '../../domain/reporteImprimible';
import { imprimirHtml } from './imprimir';
import { usePacientesEnVivo } from './usePacientesEnVivo';
import { ProShell } from './ProShell';

const DIAS_TENDENCIA = 14;
const DIAS_MACROS = 7;

const COLOR_ESTADO: Record<string, string> = {
  Óptimo: C.lime,
  Riesgo: AMARILLO,
  Crítico: C.red,
  'Intervención Requerida': C.red,
  Onboarding: C.muted,
};

/** Consumos de los últimos 14 días de cada paciente con plan activo */
async function cargarSeries(planes: PlanNutricional[]): Promise<SeriePaciente[]> {
  const desde = fechaHace(DIAS_TENDENCIA - 1);
  return Promise.all(
    planes.map(async p => ({
      consumos: await ConsumoService.getDesde(p.pacienteUid, desde),
      metaKcal: p.calorias,
      proteinaG: p.proteinaG,
      carbohidratosG: p.carbohidratosG,
      grasasG: p.grasasG,
    })),
  );
}

export function Reports({ go, profesionalUid, nombre }: ProProps) {
  const { pacientes, loading } = usePacientesEnVivo(profesionalUid);
  const [planes, setPlanes] = useState<PlanNutricional[]>([]);
  const [recarga, setRecarga] = useState(0);
  const [datos, setDatos] = useState<{ clave: string; series: SeriePaciente[]; error: boolean } | null>(null);
  useEffect(() => PlanService.escucharPorProfesional(profesionalUid, setPlanes), [profesionalUid]);

  // Solo planes activos de pacientes que siguen asociados
  const uids = new Set(pacientes.map(p => p.uid));
  const activos = planes.filter(p => p.activo && uids.has(p.pacienteUid));
  const clave = `${activos.map(p => `${p.id}:${p.calorias}`).sort().join('|')}#${recarga}`;

  useEffect(() => {
    let vigente = true;
    cargarSeries(activos)
      .then(series => vigente && setDatos({ clave, series, error: false }))
      .catch(e => {
        console.warn('No se pudieron leer los consumos de la cohorte', e);
        if (vigente) setDatos({ clave, series: [], error: true });
      });
    return () => {
      vigente = false;
    };
    // `clave` resume los planes activos: no se vuelve a leer si no cambian
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  const cargando = loading || datos?.clave !== clave;
  const series = datos?.series ?? [];
  const resumen = resumenCohorte(pacientes, hoy());
  const tendencia = tendenciaCohorte(series, fechaHace(DIAS_TENDENCIA - 1), hoy());
  const macros = cumplimientoMacros(series, fechaHace(DIAS_MACROS - 1));
  const diasConDatos = tendencia.filter(t => t.promedio !== null);
  const resumenTendencia = diasConDatos.length
    ? `Adherencia diaria de la cohorte en los últimos ${DIAS_TENDENCIA} días: ` +
      tendencia.map(t => `${Number(t.fecha.slice(8))}: ${t.promedio === null ? 'sin datos' : `${t.promedio} %`}`).join(', ')
    : 'Sin registros de alimentos en los últimos 14 días';

  return (
    <ProShell screen="reports" go={go} nombre={nombre}>
      <View style={styles.row}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Title>ANALÍTICAS DEL SISTEMA</Title>
          <Text style={styles.body}>Datos reales de tus pacientes, calculados desde sus registros diarios.</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="ACTUALIZAR" ghost onPress={() => setRecarga(r => r + 1)} disabled={cargando}/>
          {ES_WEB && (
            <Button label="DESCARGAR PDF" disabled={cargando} onPress={() => imprimirHtml(armarReporteHtml({
              profesional: nombre, fecha: hoy(), resumen, tendencia, macros, pacientes,
            }))}/>
          )}
        </View>
      </View>

      <View style={styles.proGrid}>
        <Stat label="PACIENTES ACTIVOS" value={String(resumen.total)}/>
        <Stat label="ADHERENCIA PROMEDIO" value={resumen.adherenciaPromedio === null ? '—' : `${resumen.adherenciaPromedio}%`}/>
        <Stat label="EN ALERTA" value={String(resumen.enAlerta)}/>
        <Stat label="REGISTRARON HOY" value={`${resumen.registraronHoy} / ${resumen.total}`}/>
      </View>

      {datos?.error && (
        <Card style={styles.alert}>
          <Text style={{ color: C.red, fontWeight: '800', fontSize: 12 }}>No se pudieron leer los consumos. Revisa la conexión y presiona ACTUALIZAR.</Text>
        </Card>
      )}

      <Card>
        <Title dark>TENDENCIA DE ADHERENCIA DE LA COHORTE</Title>
        <Text style={styles.body}>Promedio diario de los pacientes que registraron alimentos (cada uno con tope de 100 %). Últimos {DIAS_TENDENCIA} días.</Text>
        {cargando ? (
          <ActivityIndicator color={C.lime} style={{ margin: 20 }}/>
        ) : (
          <View accessible accessibilityRole="image" accessibilityLabel={resumenTendencia}>
            <View style={styles.chart}>
              {tendencia.map(t => (
                <View key={t.fecha} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
                  {t.promedio !== null && <Text style={{ color: C.muted, fontSize: 9, fontWeight: '800' }}>{t.promedio}</Text>}
                  {/* Sin styles.chartBar: su flex:1 (y un flex:0 encima) en web fija flexBasis 0 y deja la barra en 0 px de alto */}
                  <View style={[{ alignSelf: 'stretch', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
                    t.promedio === null ? { height: 2, backgroundColor: C.line } : { height: Math.max(4, t.promedio * 0.9), backgroundColor: t.promedio >= 80 ? C.lime : t.promedio >= 60 ? AMARILLO : C.red }]}/>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              {tendencia.map(t => (
                <Text key={t.fecha} style={{ flex: 1, textAlign: 'center', color: t.fecha === hoy() ? C.lime : C.muted, fontSize: 9, fontWeight: '700' }}>
                  {Number(t.fecha.slice(8))}
                </Text>
              ))}
            </View>
            {!diasConDatos.length && <Text style={[styles.body, { marginTop: 8 }]}>Aún no hay registros de alimentos en este periodo.</Text>}
          </View>
        )}
      </Card>

      <View style={styles.split}>
        <Card style={styles.flex}>
          <Title dark>DISTRIBUCIÓN POR ESTADO</Title>
          {resumen.total === 0 ? (
            <Text style={styles.body}>Aún no tienes pacientes. Agrégalos desde USUARIOS.</Text>
          ) : (
            ESTADOS.map(e => (
              <View key={e} style={styles.macro}>
                <View style={styles.row}>
                  <Text style={[styles.macroLabel, { color: COLOR_ESTADO[e] }]}>{e.toUpperCase()}</Text>
                  <Text style={styles.macroValue}>{resumen.porEstado[e]} de {resumen.total}</Text>
                </View>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${(resumen.porEstado[e] / resumen.total) * 100}%`, backgroundColor: COLOR_ESTADO[e] }]}/>
                </View>
              </View>
            ))
          )}
        </Card>

        <Card style={styles.flex}>
          <Title dark>CUMPLIMIENTO DE MACROS</Title>
          <Text style={styles.body}>Gramos promedio por día con registros, comparados con el plan. Últimos {DIAS_MACROS} días.</Text>
          {cargando ? (
            <ActivityIndicator color={C.lime} style={{ margin: 20 }}/>
          ) : !macros ? (
            <Text style={styles.body}>Sin registros en los últimos {DIAS_MACROS} días de pacientes con plan activo.</Text>
          ) : (
            <>
              {([['PROTEÍNA', macros.proteina], ['CARBOHIDRATOS', macros.carbohidratos], ['GRASAS', macros.grasas]] as const).map(([label, m]) => (
                <Macro key={label} label={`${label} · ${m.pct}%`} now={`${m.consumidoG} g`} goal={`${m.metaG} g`} percent={Math.min(100, m.pct)}/>
              ))}
              <Text style={[styles.body, { fontSize: 11 }]}>Basado en {macros.dias} {macros.dias === 1 ? 'día-paciente' : 'días-paciente'} con registros.</Text>
            </>
          )}
        </Card>
      </View>
    </ProShell>
  );
}
