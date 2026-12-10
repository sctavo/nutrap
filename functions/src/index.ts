/**
 * Cloud Functions de Nutrap
 * ─────────────────────────
 *  · guardarPlan          (callable, INT-06)  — HU-2.01, TC-FUNC-07/08, TC-INTEG-04
 *  · calcularAdherencia   (programada diaria) — HU-2.02, TC-FUNC-09/10, TC-INTEG-08
 *
 * Ambas usan la misma lógica de dominio que la app (src/domain, copiada a
 * src/compartido por `npm run copiar-dominio`).
 *
 * Despliegue: requiere el plan Blaze de Firebase. Sin Blaze se pueden probar
 * en el emulador (npm run serve). La app las usa solo si
 * USAR_CLOUD_FUNCTIONS = true en src/config/funciones.ts.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { diasFueraDeTolerancia, desviacionPct, TOLERANCIA_DESVIACION_PCT } from './compartido/domain/reglasPlan';
import {
  evaluarAdherencia,
  promedioAdherencia,
  serieDiaria,
  inicioEvaluacion,
  DIAS_PROMEDIO,
} from './compartido/domain/adherencia';
import type { DietaSemanal, ComidaPlanificada, PlanNutricional, ExpedientePaciente } from './compartido/types/models';

initializeApp();
const db = getFirestore();

const ZONA = 'America/Santiago';
const fechaHace = (dias: number) =>
  new Date(Date.now() - dias * 86_400_000).toLocaleDateString('sv-SE', { timeZone: ZONA });

// ─── guardarPlan ──────────────────────────────────────────────────────────────

const TIPOS = ['DESAYUNO', 'COLACIÓN', 'ALMUERZO', 'ONCE', 'CENA'];
const DIAS_VALIDOS = ['0', '1', '2', '3', '4', '5', '6'];

/** Valida la forma de la dieta recibida (el cliente no es de confianza) */
function validarForma(dieta: unknown): DietaSemanal {
  if (!dieta || typeof dieta !== 'object' || Array.isArray(dieta)) {
    throw new HttpsError('invalid-argument', 'DIETA_INVALIDA', {
      motivo: 'La dieta debe ser un objeto con días 0 a 6.',
    });
  }
  for (const [dia, comidas] of Object.entries(dieta as Record<string, unknown>)) {
    if (!DIAS_VALIDOS.includes(dia) || !Array.isArray(comidas) || comidas.length > 20) {
      throw new HttpsError('invalid-argument', 'DIETA_INVALIDA', { motivo: `Día "${dia}" inválido.` });
    }
    for (const c of comidas as Partial<ComidaPlanificada>[]) {
      const ok =
        c &&
        typeof c.id === 'string' &&
        TIPOS.includes(String(c.tipo)) &&
        typeof c.descripcion === 'string' &&
        c.descripcion.length > 0 &&
        c.descripcion.length <= 200 &&
        typeof c.kcal === 'number' &&
        c.kcal >= 0 &&
        c.kcal <= 5000 &&
        (c.hora === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(c.hora));
      if (!ok) throw new HttpsError('invalid-argument', 'DIETA_INVALIDA', { motivo: `Comida inválida el día ${dia}.` });
    }
  }
  return dieta as DietaSemanal;
}

/**
 * Guarda la dieta semanal del plan activo de un paciente, revalidando en el
 * servidor la regla de desviación calórica ±5 % (HU-2.01).
 *
 * Entrada:  { planId: string, dieta: DietaSemanal }
 * Salida:   { planId, estado: 'ACTIVO', desviacionPct }   (la mayor desviación diaria)
 * Errores:  unauthenticated · permission-denied · not-found · invalid-argument
 *           failed-precondition "DESVIACION_CALORICA_EXCEDIDA"
 *             details { desviacionPct, toleranciaPct, dias: [...] }
 */
export const guardarPlan = onCall<{ planId?: string; dieta?: unknown }>(async request => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Debes iniciar sesión.');

  const perfil = await db.doc(`users/${uid}`).get();
  if (perfil.get('rol') !== 'PROFESIONAL')
    throw new HttpsError('permission-denied', 'Solo un nutricionista puede guardar planes.');

  const planId = request.data?.planId;
  if (typeof planId !== 'string' || !planId) throw new HttpsError('invalid-argument', 'Falta planId.');
  const planRef = db.doc(`planes/${planId}`);
  const planSnap = await planRef.get();
  if (!planSnap.exists) throw new HttpsError('not-found', 'El plan no existe.');
  const plan = planSnap.data() as PlanNutricional;
  if (plan.profesionalUid !== uid) throw new HttpsError('permission-denied', 'El plan pertenece a otro nutricionista.');
  if (!plan.activo) throw new HttpsError('failed-precondition', 'PLAN_INACTIVO');

  const dieta = validarForma(request.data?.dieta);

  const fuera = diasFueraDeTolerancia(dieta, plan.calorias);
  if (fuera.length > 0) {
    throw new HttpsError('failed-precondition', 'DESVIACION_CALORICA_EXCEDIDA', {
      desviacionPct: Math.max(...fuera.map(f => f.desviacionPct)),
      toleranciaPct: TOLERANCIA_DESVIACION_PCT,
      dias: fuera,
    });
  }

  const desviaciones = Object.values(dieta)
    .filter((c): c is ComidaPlanificada[] => !!c && c.length > 0)
    .map(c =>
      desviacionPct(
        c.reduce((s, x) => s + x.kcal, 0),
        plan.calorias,
      ),
    );

  const batch = db.batch();
  batch.update(planRef, { dieta });
  batch.update(db.doc(`users/${plan.pacienteUid}`), { dieta });
  await batch.commit();

  // TODO Sprint 3: notificación push al paciente (FCM) con { tipo: 'PLAN_ACTUALIZADO', planId }
  logger.info('guardarPlan', { planId, profesionalUid: uid, pacienteUid: plan.pacienteUid });
  return { planId, estado: 'ACTIVO', desviacionPct: desviaciones.length ? Math.max(...desviaciones) : 0 };
});

// ─── calcularAdherencia ───────────────────────────────────────────────────────

/** Recalcula un expediente con la máquina de estados (misma lógica que la app) */
export async function recalcularExpediente(
  uid: string,
  e: ExpedientePaciente,
  ayer: string,
): Promise<Partial<ExpedientePaciente>> {
  const desde = inicioEvaluacion(e.metricasDesde ?? e.fechaIngreso, ayer);
  const hace7 = fechaHace(DIAS_PROMEDIO);
  const desdeConsulta = desde < hace7 ? desde : hace7;
  const snap = await db
    .collection(`consumo/${uid}/diario`)
    .where('fecha', '>=', desdeConsulta)
    .where('fecha', '<=', ayer)
    .get();
  const consumos = snap.docs.map(d => ({
    fecha: d.id,
    ...(d.data() as { totalCalorias?: number; registros?: unknown[] }),
  }));

  const serie = serieDiaria(consumos, desdeConsulta, ayer, e.caloriasObjetivo);
  const { estado, transiciones } = evaluarAdherencia(
    serie.filter(d => d.fecha >= desde),
    e.estadoInicial ?? 'Onboarding',
  );
  return {
    estado,
    adherencia: promedioAdherencia(serie) ?? 0,
    transiciones: transiciones.slice(-20),
    evaluadoHasta: ayer,
  };
}

/**
 * Todos los días a las 00:15 (hora de Chile) evalúa el día que terminó para
 * cada paciente. Es idempotente: recalcula desde `metricasDesde`, así que
 * ejecutarla dos veces (o junto con la app) deja el mismo resultado.
 */
export const calcularAdherencia = onSchedule({ schedule: '15 0 * * *', timeZone: ZONA }, async () => {
  const ayer = fechaHace(1);
  const expedientes = await db.collection('expedientes').get();
  let actualizados = 0;
  let cambiosDeEstado = 0;

  for (const doc of expedientes.docs) {
    const e = doc.data() as ExpedientePaciente;
    try {
      const cambios = await recalcularExpediente(doc.id, e, ayer);
      if (cambios.estado !== e.estado) cambiosDeEstado++;
      await doc.ref.update(cambios);
      actualizados++;
      // TODO Sprint 3: si pasó a 'Intervención Requerida', notificar al nutricionista (una sola vez)
    } catch (err) {
      logger.error('No se pudo recalcular la adherencia', { uid: doc.id, err });
    }
  }
  logger.info('calcularAdherencia', { ayer, expedientes: expedientes.size, actualizados, cambiosDeEstado });
});
