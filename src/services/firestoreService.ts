import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  arrayUnion,
  increment,
  serverTimestamp,
  writeBatch,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { USAR_CLOUD_FUNCTIONS, llamarGuardarPlan } from '../config/funciones';
import type {
  UserProfile,
  MetaNutricional,
  ConsumoDiario,
  RegistroAlimento,
  ExpedientePaciente,
  PlanNutricional,
  DietaSemanal,
} from '../types/models';
import {
  evaluarAdherencia, promedioAdherencia, serieDiaria, inicioEvaluacion, DIAS_PROMEDIO,
} from '../domain/adherencia';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Fecha local de Santiago en formato yyyy-MM-dd, hace `dias` días (0 = hoy) */
export function fechaHace(dias: number): string {
  return new Date(Date.now() - dias * 86_400_000)
    .toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });
}

/** Fecha local de Santiago en formato yyyy-MM-dd */
export function hoy(): string {
  return fechaHace(0);
}

/** Calorías registradas hoy según el expediente (0 si el último registro es de otro día) */
export function kcalDeHoy(e: ExpedientePaciente): number {
  return e.fechaUltimoRegistro === hoy() ? (e.kcalHoy ?? 0) : 0;
}

/** Meta de agua diaria por defecto (8 vasos de 250 ml) */
export const META_AGUA_ML = 2000;
export const VASO_ML = 250;

/** ConsumoDiario vacío para cuando no hay doc en Firestore */
function consumoVacio(fecha: string = hoy()): ConsumoDiario {
  return {
    fecha,
    registros:          [],
    totalCalorias:      0,
    totalProteina:      0,
    totalCarbohidratos: 0,
    totalGrasas:        0,
  };
}

/**
 * Completa los campos que faltan: un día puede existir solo con agua o peso
 * registrados (sin alimentos), y entonces no trae registros ni totales.
 */
function normalizar(data: any, fecha: string): ConsumoDiario {
  return { ...consumoVacio(fecha), ...data, registros: data?.registros ?? [] };
}

// ─── PerfilService ────────────────────────────────────────────────────────────
export const PerfilService = {

  async get(uid: string): Promise<UserProfile> {
    const snap = await getDoc(doc(db, 'users', uid));
    return { uid, ...snap.data() } as UserProfile;
  },

  /**
   * El paciente cambia su nombre desde PERFIL. También se copia al expediente
   * para que el nutricionista lo vea actualizado en el portal.
   */
  async actualizarNombre(uid: string, nombre: string): Promise<void> {
    await updateDoc(doc(db, 'users', uid), { nombre });
    const exp = doc(db, 'expedientes', uid);
    try {
      if ((await getDoc(exp)).exists()) await updateDoc(exp, { nombre });
    } catch (e) {
      // Si las reglas publicadas aún no lo permiten, el perfil igual queda actualizado
      console.warn('No se pudo actualizar el nombre en el expediente', e);
    }
  },

  /**
   * Escucha users/{uid} en tiempo real. Cada vez que el nutricionista cambia
   * algo (asociación, plan, metas) el callback recibe el perfil actualizado.
   */
  escuchar(uid: string, callback: (perfil: UserProfile) => void): Unsubscribe {
    return onSnapshot(doc(db, 'users', uid), snap => {
      if (snap.exists()) callback({ uid, ...snap.data() } as UserProfile);
    });
  },

  async actualizarMeta(uid: string, meta: MetaNutricional): Promise<void> {
    await updateDoc(doc(db, 'users', uid), { meta });
  },
};

// ─── ConsumoService ───────────────────────────────────────────────────────────
export const ConsumoService = {

  async getHoy(uid: string): Promise<ConsumoDiario> {
    const fecha = hoy();
    const ref   = doc(db, 'consumo', uid, 'diario', fecha);
    const snap  = await getDoc(ref);
    return normalizar(snap.exists() ? snap.data() : null, fecha);
  },

  /** Consumo de un día (yyyy-MM-dd) en tiempo real */
  escucharDia(uid: string, fecha: string, callback: (c: ConsumoDiario) => void): Unsubscribe {
    return onSnapshot(doc(db, 'consumo', uid, 'diario', fecha), snap => {
      callback(normalizar(snap.exists() ? snap.data() : null, fecha));
    });
  },

  /** Consumo de hoy en tiempo real (dashboard y escaneos recientes) */
  escucharHoy(uid: string, callback: (c: ConsumoDiario) => void): Unsubscribe {
    return ConsumoService.escucharDia(uid, hoy(), callback);
  },

  /** Suma (o resta, con ml negativo) agua al día de hoy. Nunca baja de 0. */
  async agregarAgua(uid: string, ml: number): Promise<void> {
    const fecha = hoy();
    const ref   = doc(db, 'consumo', uid, 'diario', fecha);
    if (ml < 0) {
      const actual = (await getDoc(ref)).data()?.aguaMl ?? 0;
      ml = Math.max(-actual, ml);
      if (ml === 0) return;
    }
    await setDoc(ref, { fecha, aguaMl: increment(ml) }, { merge: true });
  },

  /**
   * Registra el peso de hoy (opcional para el paciente):
   *  - consumo/{uid}/diario/{hoy}.pesoKg  → historial
   *  - users/{uid}.pesoActual             → su app lo ve al instante
   *  - expedientes/{uid}.peso             → su nutricionista lo ve en el portal
   */
  async registrarPeso(uid: string, kg: number): Promise<void> {
    const fecha = hoy();
    await setDoc(doc(db, 'consumo', uid, 'diario', fecha), { fecha, pesoKg: kg }, { merge: true });
    await updateDoc(doc(db, 'users', uid), { pesoActual: kg, pesoFecha: fecha });
    const exp = doc(db, 'expedientes', uid);
    if ((await getDoc(exp)).exists()) await updateDoc(exp, { peso: kg });
  },

  /** Todos los días con registros desde `fecha` (yyyy-MM-dd) hasta hoy */
  async getDesde(uid: string, fecha: string): Promise<ConsumoDiario[]> {
    const q = query(collection(db, 'consumo', uid, 'diario'), where('fecha', '>=', fecha));
    return (await getDocs(q)).docs.map(d => normalizar(d.data(), d.id));
  },

  /**
   * Agrega un alimento al día de hoy con UNA sola escritura atómica
   * (TC-INTEG-03): arrayUnion para el registro e increment para los totales.
   * No se lee el documento antes, así dos registros simultáneos (dos
   * dispositivos, doble toque) nunca se pisan ni pierden calorías.
   * Funciona igual si el día no existe o si solo tenía agua/peso (merge).
   */
  async agregarAlimento(uid: string, alimento: RegistroAlimento): Promise<void> {
    const fecha = hoy();
    await setDoc(doc(db, 'consumo', uid, 'diario', fecha), {
      fecha,
      registros:          arrayUnion(alimento),
      totalCalorias:      increment(alimento.calorias),
      totalProteina:      increment(alimento.proteina),
      totalCarbohidratos: increment(alimento.carbohidratos),
      totalGrasas:        increment(alimento.grasas),
      actualizadoEn:      serverTimestamp(),
    }, { merge: true });

    // Avisar al nutricionista (su portal escucha el expediente en tiempo real)
    await ExpedienteService.actualizarSeguimiento(uid, alimento.nombre);
  },
};

// ─── ExpedienteService ────────────────────────────────────────────────────────
export const ExpedienteService = {

  /** Todos los pacientes asociados a un profesional */
  async getPorProfesional(profesionalUid: string): Promise<ExpedientePaciente[]> {
    const q    = query(
      collection(db, 'expedientes'),
      where('profesionalUid', '==', profesionalUid),
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as ExpedientePaciente);
  },

  /** Igual que getPorProfesional, pero en tiempo real */
  escucharPorProfesional(profesionalUid: string, callback: (e: ExpedientePaciente[]) => void): Unsubscribe {
    const q = query(collection(db, 'expedientes'), where('profesionalUid', '==', profesionalUid));
    return onSnapshot(q, snap => callback(snap.docs.map(d => d.data() as ExpedientePaciente)));
  },

  /**
   * Actualiza el seguimiento del día (lo llama la app al registrar comida o peso)
   * y luego recalcula la adherencia. El portal lo escucha en tiempo real.
   */
  async actualizarSeguimiento(uid: string, ultimoAlimento?: string): Promise<void> {
    const ref = doc(db, 'expedientes', uid);
    if (!(await getDoc(ref)).exists()) return; // paciente aún no asociado

    // Solo cuenta como "último registro" si de verdad se registró un alimento
    if (ultimoAlimento) {
      const hoyStr = hoy();
      const delDia = await getDoc(doc(db, 'consumo', uid, 'diario', hoyStr));
      await updateDoc(ref, {
        kcalHoy:             normalizar(delDia.exists() ? delDia.data() : null, hoyStr).totalCalorias,
        fechaUltimoRegistro: hoyStr,
        ultimoRegistroTs:    Date.now(),
        ultimoAlimento,
      });
    }

    await ExpedienteService.recalcularAdherencia(uid);
  },

  /**
   * Recalcula estado y porcentaje de adherencia con la máquina de estados de la
   * HU-2.02 (src/domain/adherencia.ts), usando los días completos hasta ayer.
   * Es idempotente: siempre parte desde `metricasDesde` con `estadoInicial`.
   * La llaman la app del paciente, el portal (si el expediente está
   * desactualizado) y la Cloud Function programada calcularAdherencia.
   */
  async recalcularAdherencia(uid: string): Promise<void> {
    const ref  = doc(db, 'expedientes', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const e = snap.data() as ExpedientePaciente;

    const ayer   = fechaHace(1);
    const desde  = inicioEvaluacion(e.metricasDesde ?? e.fechaIngreso, ayer);
    // El porcentaje mostrado usa siempre los últimos 7 días, aunque se hayan reiniciado las métricas
    const desdeConsulta = desde < fechaHace(DIAS_PROMEDIO) ? desde : fechaHace(DIAS_PROMEDIO);
    const q = query(collection(db, 'consumo', uid, 'diario'), where('fecha', '>=', desdeConsulta), where('fecha', '<=', ayer));
    const consumos = (await getDocs(q)).docs.map(d => normalizar(d.data(), d.id));

    const serie = serieDiaria(consumos, desdeConsulta, ayer, e.caloriasObjetivo);
    const { estado, transiciones } = evaluarAdherencia(serie.filter(d => d.fecha >= desde), e.estadoInicial ?? 'Onboarding');

    await updateDoc(ref, {
      estado,
      adherencia:    promedioAdherencia(serie) ?? 0,
      transiciones:  transiciones.slice(-20),
      evaluadoHasta: ayer,
    });
  },

  /**
   * HU-2.03 · El nutricionista registra un control: peso, talla, cintura y
   * notas. Guarda el peso en el historial y vuelve a evaluar la adherencia.
   */
  async actualizarAntropometria(
    uid: string,
    datos: { peso: number; altura: number; cintura: number; notas: string },
  ): Promise<void> {
    const fecha = hoy();
    await updateDoc(doc(db, 'expedientes', uid), {
      ...datos,
      antropometriaFecha: fecha,
      historialPeso: arrayUnion({ fecha, kg: datos.peso }),
    });
    await ExpedienteService.recalcularAdherencia(uid);
  },

  /**
   * Busca un paciente por email para asociarlo.
   * Por las reglas de seguridad, un nutricionista solo puede ver pacientes
   * SIN nutricionista o que ya son suyos; los de otros profesionales no
   * aparecen (no se revela que existen).
   */
  async buscarPacientePorEmail(email: string, profesionalUid: string): Promise<{ paciente: UserProfile; yaEsMio: boolean } | null> {
    const buscar = async (dueno: string | null) => {
      const q = query(
        collection(db, 'users'),
        where('email', '==', email.trim().toLowerCase()),
        where('rol', '==', 'PACIENTE'),
        where('profesionalUid', '==', dueno),
      );
      const snap = await getDocs(q);
      return snap.empty ? null : ({ uid: snap.docs[0].id, ...snap.docs[0].data() } as UserProfile);
    };
    const disponible = await buscar(null);
    if (disponible) return { paciente: disponible, yaEsMio: false };
    const mio = await buscar(profesionalUid);
    return mio ? { paciente: mio, yaEsMio: true } : null;
  },

  /**
   * Asocia un paciente al profesional:
   *  1. Actualiza users/{pacienteUid} → estado: 'activo', profesionalUid
   *  2. Crea/actualiza expedientes/{pacienteUid}
   */
  async asociarPaciente(
    profesionalUid: string,
    paciente: UserProfile,
  ): Promise<void> {
    // 1. Activar al paciente y vincularlo
    await updateDoc(doc(db, 'users', paciente.uid), {
      estado:        'activo',
      profesionalUid,
      activadoEn:    serverTimestamp(),
    });

    // 2. Crear expediente
    const expediente: ExpedientePaciente = {
      uid:             paciente.uid,
      nombre:          paciente.nombre,
      email:           paciente.email,
      peso:            0,
      altura:          0,
      adherencia:      0,
      estado:          'Onboarding',
      caloriasObjetivo: paciente.meta?.caloriasObjetivo ?? 2000,
      profesionalUid,
      fechaIngreso:    hoy(),
      // La adherencia se evalúa desde hoy, partiendo en Onboarding
      metricasDesde:   hoy(),
      estadoInicial:   'Onboarding',
      transiciones:    [],
    };

    await setDoc(doc(db, 'expedientes', paciente.uid), expediente, { merge: true });
  },

  async guardar(expediente: ExpedientePaciente): Promise<void> {
    await setDoc(doc(db, 'expedientes', expediente.uid), expediente, { merge: true });
  },
};

// ─── PlanService ──────────────────────────────────────────────────────────────
export type NuevoPlan = Omit<PlanNutricional, 'id' | 'activo' | 'creadoEn'>;

export const PlanService = {

  /** Planes de un profesional en tiempo real (más recientes primero) */
  escucharPorProfesional(profesionalUid: string, callback: (p: PlanNutricional[]) => void): Unsubscribe {
    const q = query(collection(db, 'planes'), where('profesionalUid', '==', profesionalUid));
    return onSnapshot(q, snap => callback(
      snap.docs.map(d => d.data() as PlanNutricional).sort((a, b) => b.creadoEn - a.creadoEn),
    ));
  },

  /** Planes de un profesional (más recientes primero) */
  async getPorProfesional(profesionalUid: string): Promise<PlanNutricional[]> {
    const q    = query(collection(db, 'planes'), where('profesionalUid', '==', profesionalUid));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => d.data() as PlanNutricional)
      .sort((a, b) => b.creadoEn - a.creadoEn);
  },

  /**
   * Asigna un plan a un paciente, en una sola escritura atómica:
   *  1. Desactiva el plan activo anterior del paciente (si existe)
   *  2. Crea planes/{id} como activo
   *  3. Actualiza users/{pacienteUid}.meta → el dashboard del paciente usa estas metas
   *  4. Actualiza expedientes/{pacienteUid} con las calorías y el plan activo
   */
  async asignar(plan: NuevoPlan): Promise<PlanNutricional> {
    const anteriores = await PlanService.getPorProfesional(plan.profesionalUid);
    const batch = writeBatch(db);

    const activosPrevios = anteriores.filter(p => p.pacienteUid === plan.pacienteUid && p.activo);
    activosPrevios.forEach(p => batch.update(doc(db, 'planes', p.id), { activo: false }));

    const ref = doc(collection(db, 'planes'));
    const nuevo: PlanNutricional = { ...plan, id: ref.id, activo: true, creadoEn: Date.now() };
    // Si solo se ajustan calorías/macros, la dieta armada se conserva en el plan nuevo
    const dietaPrevia = activosPrevios.find(p => p.dieta)?.dieta;
    if (dietaPrevia) nuevo.dieta = dietaPrevia;
    batch.set(ref, nuevo);

    const meta: MetaNutricional = {
      caloriasObjetivo:      plan.calorias,
      proteinaObjetivo:      plan.proteinaG,
      carbohidratosObjetivo: plan.carbohidratosG,
      grasasObjetivo:        plan.grasasG,
    };
    batch.update(doc(db, 'users', plan.pacienteUid), { meta });
    // HU-2.02: al ajustar el plan se reinician las métricas. Un paciente que ya
    // tenía datos vuelve a Óptimo; uno nuevo sigue en Onboarding.
    const expediente = (await getDoc(doc(db, 'expedientes', plan.pacienteUid))).data() as ExpedientePaciente | undefined;
    const estadoReinicio = !expediente || expediente.estado === 'Onboarding' ? 'Onboarding' : 'Óptimo';
    batch.update(doc(db, 'expedientes', plan.pacienteUid), {
      caloriasObjetivo: plan.calorias,
      planActivoId:     ref.id,
      metricasDesde:    hoy(),
      estadoInicial:    estadoReinicio,
      estado:           estadoReinicio,
      transiciones:     [],
      evaluadoHasta:    fechaHace(1),
    });

    await batch.commit();
    return nuevo;
  },

  /**
   * Guarda la dieta semanal del plan:
   *  - planes/{id}.dieta     → para el portal
   *  - users/{paciente}.dieta → la app del paciente la recibe en vivo
   */
  async guardarDieta(plan: PlanNutricional, dieta: DietaSemanal): Promise<void> {
    // Con Cloud Functions desplegadas, el servidor revalida la desviación ±5 %
    if (USAR_CLOUD_FUNCTIONS) {
      try {
        await llamarGuardarPlan(plan.id, dieta);
        return;
      } catch (e: any) {
        if (e?.message === 'DESVIACION_CALORICA_EXCEDIDA') {
          const d = e.details as { desviacionPct: number; toleranciaPct: number };
          throw new Error(`El servidor rechazó la dieta: desviación de ${d.desviacionPct} % (máximo ${d.toleranciaPct} %).`);
        }
        throw e;
      }
    }
    const batch = writeBatch(db);
    batch.update(doc(db, 'planes', plan.id), { dieta });
    batch.update(doc(db, 'users', plan.pacienteUid), { dieta });
    await batch.commit();
  },
};
