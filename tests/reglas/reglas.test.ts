/**
 * tests/reglas.test.ts — Pruebas de las reglas de seguridad de Firestore
 * ───────────────────────────────────────────────────────────────────────
 * Cubre TC-INTEG-05 (aislamiento de datos por rol) del Plan de Pruebas.
 *
 * Requiere el emulador de Firestore corriendo en localhost:8080:
 *     docker-compose up -d            (usa el docker-compose.yml del proyecto)
 *
 * Ejecutar:
 *     npm run test:reglas
 *
 * En GitHub Actions se ejecuta con el emulador oficial (firebase emulators:exec).
 * Forma parte de TC-AUTO-02.
 */
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  increment,
  arrayUnion,
  writeBatch,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

// Personajes de las pruebas
const PAC = 'paciente1'; // paciente de NUT
const PEND = 'pendiente1'; // paciente sin nutricionista
const NUT = 'nutri1';
const OTRO = 'nutri2'; // otro nutricionista
const AJENO = 'paciente2'; // paciente de OTRO

const como = (uid: string, email = `${uid}@qa.nutrap.test`) => env.authenticatedContext(uid, { email }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'nutrap-dev',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const pro = (uid: string) => ({
      uid,
      nombre: uid,
      email: `${uid}@qa.nutrap.test`,
      rol: 'PROFESIONAL',
      rut: '1-9',
      codigoIdentificador: '123456',
    });
    const pac = (uid: string, dueno: string | null) => ({
      uid,
      nombre: uid,
      email: `${uid}@qa.nutrap.test`,
      rol: 'PACIENTE',
      estado: dueno ? 'activo' : 'pendiente',
      profesionalUid: dueno,
    });
    await setDoc(doc(db, 'users', NUT), pro(NUT));
    await setDoc(doc(db, 'users', OTRO), pro(OTRO));
    await setDoc(doc(db, 'users', PAC), pac(PAC, NUT));
    await setDoc(doc(db, 'users', AJENO), pac(AJENO, OTRO));
    await setDoc(doc(db, 'users', PEND), pac(PEND, null));
    await setDoc(doc(db, 'expedientes', PAC), {
      uid: PAC,
      nombre: PAC,
      profesionalUid: NUT,
      caloriasObjetivo: 2000,
      adherencia: 0,
      estado: 'Onboarding',
    });
    await setDoc(doc(db, 'expedientes', AJENO), {
      uid: AJENO,
      nombre: AJENO,
      profesionalUid: OTRO,
      caloriasObjetivo: 2000,
      adherencia: 0,
      estado: 'Onboarding',
    });
    await setDoc(doc(db, 'consumo', PAC, 'diario', '2026-12-07'), {
      fecha: '2026-12-07',
      registros: [],
      totalCalorias: 500,
    });
  });
});

describe('Registro (users/create)', () => {
  it('un paciente nuevo se registra pendiente y sin nutricionista', async () => {
    await assertSucceeds(
      setDoc(doc(como('nuevo'), 'users', 'nuevo'), {
        uid: 'nuevo',
        nombre: 'Nuevo',
        email: 'nuevo@qa.nutrap.test',
        rol: 'PACIENTE',
        estado: 'pendiente',
        profesionalUid: null,
      }),
    );
  });
  it('un paciente NO puede registrarse ya activo ni con nutricionista', async () => {
    await assertFails(
      setDoc(doc(como('nuevo'), 'users', 'nuevo'), {
        uid: 'nuevo',
        nombre: 'Nuevo',
        email: 'nuevo@qa.nutrap.test',
        rol: 'PACIENTE',
        estado: 'activo',
        profesionalUid: NUT,
      }),
    );
  });
  it('un nutricionista necesita un código de 6 dígitos', async () => {
    const base = { uid: 'pro', nombre: 'Pro', email: 'pro@qa.nutrap.test', rol: 'PROFESIONAL', rut: '1-9' };
    await assertFails(setDoc(doc(como('pro'), 'users', 'pro'), { ...base, codigoIdentificador: '12345' }));
    await assertSucceeds(setDoc(doc(como('pro'), 'users', 'pro'), { ...base, codigoIdentificador: '123456' }));
  });
  it('nadie crea el perfil de otra persona', async () => {
    await assertFails(
      setDoc(doc(como('intruso'), 'users', 'victima'), {
        uid: 'victima',
        nombre: 'X',
        email: 'intruso@qa.nutrap.test',
        rol: 'PACIENTE',
        estado: 'pendiente',
        profesionalUid: null,
      }),
    );
  });
});

describe('Perfil (users)', () => {
  it('el paciente lee su perfil; otro paciente no', async () => {
    await assertSucceeds(getDoc(doc(como(PAC), 'users', PAC)));
    await assertFails(getDoc(doc(como(AJENO), 'users', PAC)));
  });
  it('el nutricionista lee a su paciente, pero no al de otro', async () => {
    await assertSucceeds(getDoc(doc(como(NUT), 'users', PAC)));
    await assertFails(getDoc(doc(como(NUT), 'users', AJENO)));
  });
  it('el paciente NO puede cambiarse el rol, el estado ni el nutricionista', async () => {
    const db = como(PAC);
    await assertFails(updateDoc(doc(db, 'users', PAC), { rol: 'PROFESIONAL' }));
    await assertFails(updateDoc(doc(db, 'users', PAC), { profesionalUid: OTRO }));
    await assertFails(updateDoc(doc(db, 'users', PEND), { estado: 'activo' }));
  });
  it('el paciente NO puede ponerse sus propias metas; sí registrar su peso', async () => {
    const db = como(PAC);
    await assertFails(updateDoc(doc(db, 'users', PAC), { meta: { caloriasObjetivo: 9999 } }));
    await assertSucceeds(updateDoc(doc(db, 'users', PAC), { pesoActual: 72.5, pesoFecha: '2026-12-07' }));
    await assertFails(updateDoc(doc(db, 'users', PAC), { pesoActual: -5 }));
  });
});

describe('Búsqueda y asociación', () => {
  it('el nutricionista encuentra a un paciente sin nutricionista por email', async () => {
    const q = query(
      collection(como(NUT), 'users'),
      where('email', '==', `${PEND}@qa.nutrap.test`),
      where('rol', '==', 'PACIENTE'),
      where('profesionalUid', '==', null),
    );
    await assertSucceeds(getDocs(q));
  });
  it('no puede listar pacientes sin filtrar por profesionalUid (evita enumerar pacientes ajenos)', async () => {
    await assertFails(getDocs(query(collection(como(NUT), 'users'), where('rol', '==', 'PACIENTE'))));
  });
  it('un paciente no puede buscar en la colección de usuarios', async () => {
    await assertFails(
      getDocs(
        query(collection(como(PAC), 'users'), where('rol', '==', 'PACIENTE'), where('profesionalUid', '==', null)),
      ),
    );
  });
  it('el nutricionista asocia a un paciente pendiente y crea su expediente', async () => {
    const db = como(NUT);
    await assertSucceeds(updateDoc(doc(db, 'users', PEND), { estado: 'activo', profesionalUid: NUT }));
    await assertSucceeds(
      setDoc(doc(db, 'expedientes', PEND), { uid: PEND, nombre: PEND, profesionalUid: NUT, caloriasObjetivo: 2000 }),
    );
  });
  it('NO puede "robar" un paciente que ya tiene nutricionista', async () => {
    await assertFails(updateDoc(doc(como(NUT), 'users', AJENO), { estado: 'activo', profesionalUid: NUT }));
  });
  it('NO puede asociar a un paciente a nombre de otro nutricionista', async () => {
    await assertFails(updateDoc(doc(como(NUT), 'users', PEND), { estado: 'activo', profesionalUid: OTRO }));
  });
});

describe('Consumo diario', () => {
  it('el paciente registra su consumo con incrementos atómicos', async () => {
    await assertSucceeds(
      setDoc(
        doc(como(PAC), 'consumo', PAC, 'diario', '2026-12-07'),
        {
          fecha: '2026-12-07',
          registros: arrayUnion({ id: 'a', nombre: 'Pan', calorias: 120 }),
          totalCalorias: increment(120),
        },
        { merge: true },
      ),
    );
  });
  it('nadie escribe en el consumo de otro (ni su nutricionista)', async () => {
    const data = { fecha: '2026-12-07', totalCalorias: 1 };
    await assertFails(setDoc(doc(como(AJENO), 'consumo', PAC, 'diario', '2026-12-07'), data));
    await assertFails(setDoc(doc(como(NUT), 'consumo', PAC, 'diario', '2026-12-07'), data));
  });
  it('rechaza totales negativos', async () => {
    await assertFails(
      setDoc(doc(como(PAC), 'consumo', PAC, 'diario', '2026-12-08'), { fecha: '2026-12-08', totalCalorias: -1 }),
    );
  });
  it('el nutricionista lee el consumo de su paciente; otro nutricionista no', async () => {
    await assertSucceeds(getDoc(doc(como(NUT), 'consumo', PAC, 'diario', '2026-12-07')));
    await assertFails(getDoc(doc(como(OTRO), 'consumo', PAC, 'diario', '2026-12-07')));
  });
});

describe('Expedientes', () => {
  it('el nutricionista lista solo sus expedientes', async () => {
    await assertSucceeds(getDocs(query(collection(como(NUT), 'expedientes'), where('profesionalUid', '==', NUT))));
    await assertFails(getDocs(query(collection(como(NUT), 'expedientes'), where('profesionalUid', '==', OTRO))));
  });
  it('el paciente actualiza su seguimiento, pero no su nutricionista ni sus calorías', async () => {
    const db = como(PAC);
    await assertSucceeds(updateDoc(doc(db, 'expedientes', PAC), { kcalHoy: 800, fechaUltimoRegistro: '2026-12-07' }));
    await assertFails(updateDoc(doc(db, 'expedientes', PAC), { caloriasObjetivo: 9999 }));
    await assertFails(updateDoc(doc(db, 'expedientes', PAC), { profesionalUid: OTRO }));
  });
  it('el paciente cambia su nombre en el expediente, pero no lo deja vacío', async () => {
    const db = como(PAC);
    await assertSucceeds(updateDoc(doc(db, 'expedientes', PAC), { nombre: 'Paciente Renombrado' }));
    await assertFails(updateDoc(doc(db, 'expedientes', PAC), { nombre: '' }));
  });
  it('el nutricionista registra un control antropométrico (HU-2.03)', async () => {
    await assertSucceeds(
      updateDoc(doc(como(NUT), 'expedientes', PAC), {
        peso: 72.5,
        altura: 168,
        cintura: 80,
        notas: 'Control inicial',
        antropometriaFecha: '2026-12-10',
      }),
    );
    // El paciente no puede editar sus propios datos clínicos
    await assertFails(updateDoc(doc(como(PAC), 'expedientes', PAC), { altura: 190, notas: 'editado' }));
  });
  it('un nutricionista no edita el expediente de un paciente ajeno', async () => {
    await assertFails(updateDoc(doc(como(NUT), 'expedientes', AJENO), { caloriasObjetivo: 1500 }));
  });
});

describe('Adherencia (HU-2.02)', () => {
  it('el paciente guarda el resultado del recálculo (estado, transiciones, evaluadoHasta)', async () => {
    await assertSucceeds(
      updateDoc(doc(como(PAC), 'expedientes', PAC), {
        estado: 'Riesgo',
        adherencia: 65,
        evaluadoHasta: '2026-12-06',
        transiciones: [{ fecha: '2026-12-06', de: 'Óptimo', a: 'Riesgo', motivo: 'x', adherencias: [60, 60, 60] }],
      }),
    );
  });
  it('el paciente NO puede reiniciar sus propias métricas', async () => {
    await assertFails(
      updateDoc(doc(como(PAC), 'expedientes', PAC), { metricasDesde: '2026-12-07', estadoInicial: 'Óptimo' }),
    );
  });
  it('el nutricionista recalcula y reinicia las métricas de su paciente', async () => {
    await assertSucceeds(
      updateDoc(doc(como(NUT), 'expedientes', PAC), {
        estado: 'Óptimo',
        metricasDesde: '2026-12-07',
        estadoInicial: 'Óptimo',
        transiciones: [],
        evaluadoHasta: '2026-12-06',
      }),
    );
  });
  it('el nutricionista lee el historial de consumo de su paciente para recalcular', async () => {
    await assertSucceeds(
      getDocs(
        query(
          collection(como(NUT), 'consumo', PAC, 'diario'),
          where('fecha', '>=', '2026-12-01'),
          where('fecha', '<=', '2026-12-06'),
        ),
      ),
    );
    await assertFails(
      getDocs(query(collection(como(OTRO), 'consumo', PAC, 'diario'), where('fecha', '>=', '2026-12-01'))),
    );
  });
});

describe('Planes', () => {
  const plan = (id: string, pacienteUid: string, profesionalUid: string) => ({
    id,
    nombre: 'P',
    pacienteUid,
    pacienteNombre: pacienteUid,
    profesionalUid,
    calorias: 2000,
    proteinaPct: 30,
    carbohidratosPct: 40,
    grasasPct: 30,
    proteinaG: 150,
    carbohidratosG: 200,
    grasasG: 67,
    activo: true,
    creadoEn: 1,
  });
  it('el nutricionista asigna un plan a su paciente (plan + metas + expediente en un batch)', async () => {
    const db = como(NUT);
    const b = writeBatch(db);
    b.set(doc(db, 'planes', 'p1'), plan('p1', PAC, NUT));
    b.update(doc(db, 'users', PAC), { meta: { caloriasObjetivo: 2000 } });
    b.update(doc(db, 'expedientes', PAC), { caloriasObjetivo: 2000, planActivoId: 'p1' });
    await assertSucceeds(b.commit());
  });
  it('NO puede asignar un plan a un paciente ajeno', async () => {
    await assertFails(setDoc(doc(como(NUT), 'planes', 'p2'), plan('p2', AJENO, NUT)));
  });
  it('rechaza macros que no suman 100%', async () => {
    await assertFails(setDoc(doc(como(NUT), 'planes', 'p3'), { ...plan('p3', PAC, NUT), grasasPct: 40 }));
  });
  it('el paciente lee su plan pero no puede modificarlo', async () => {
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'planes', 'p4'), plan('p4', PAC, NUT)));
    await assertSucceeds(getDoc(doc(como(PAC), 'planes', 'p4')));
    await assertFails(updateDoc(doc(como(PAC), 'planes', 'p4'), { calorias: 3000 }));
  });
});
