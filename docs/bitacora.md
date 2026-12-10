# Bitácora de desarrollo — Nutrap

Registro de lo que se hace en cada sprint: qué se cambió, por qué, qué archivos se tocaron, qué casos del *Plan Maestro de Pruebas 2.0* destraba y cómo se verificó. Sirve de base para los informes semanales y para el informe final del proyecto.

- **Repositorio:** https://github.com/sctavo/nutrap
- **Stack:** React Native 0.88 + Expo SDK 58 (TypeScript 6, modo estricto) · Firebase Auth + Cloud Firestore (proyecto `nutrap-9440b`)
- **Plataformas:** app móvil exclusiva para pacientes (Expo Go) · portal web exclusivo para nutricionistas (`npm run web`)

---

## Sprint 0 — Punto de partida y base funcional (18 y 19 de noviembre de 2026)

### Estado inicial
Prototipo visual navegable: pantallas de paciente y de nutricionista con datos fijos ("Carlos Méndez", 2.200 kcal, pacientes inventados), sin login ni persistencia. El SDK de Firebase estaba instalado pero sin configurar. El escáner consultaba Open Food Facts pero no guardaba nada.

### Trabajo realizado
| Cambio | Qué desbloqueó |
|---|---|
| Configuración de Firebase (`src/config/firebase.ts`) y servicios `authService` / `firestoreService` / modelos de datos | Persistencia real y sincronización entre dispositivos |
| Registro y login con roles (`PACIENTE` / `PROFESIONAL`); web solo nutricionistas, móvil solo pacientes | Dos subsistemas sobre un mismo backend |
| Paciente nuevo queda *pendiente* hasta que un nutricionista lo asocia (búsqueda por email) | Ningún paciente sin profesional responsable |
| Planes nutricionales: kcal objetivo + reparto de macros (con explicación de cada macro) | El nutricionista define las metas del paciente |
| Constructor de dieta semanal (lunes a domingo) | El paciente ve qué comer cada día, incluso días futuros |
| Sincronización en tiempo real (`onSnapshot`) en ambos sentidos | Lo que cambia uno lo ve el otro al instante |
| Cálculo de adherencia y estados Óptimo / Riesgo / Crítico | Indicadores reales en el portal |
| Rediseño de la app del paciente según Figma (anillo de progreso animado, navegación por día, alimentos del día, agua, peso, calendario real) | Experiencia móvil fiel al diseño |
| Rediseño del panel del nutricionista (indicadores, listado priorizado, botones Intervenir / Ver, registro del sistema) | Consola de monitoreo clínico |
| Pantallas separadas en `src/screens/auth`, `mobile` y `pro` | Código ordenado por plataforma |
| `scripts/seed.ts` con 2 nutricionistas y 7 pacientes de demostración | Datos de prueba en un solo comando |

### Estado del plan de pruebas al cierre del Sprint 0
De los 36 casos: ~7 ejecutables, 5 que fallarían por detalles corregibles y 24 que requerían funcionalidad o infraestructura pendiente.

Hallazgos que definieron el plan de sprints:
- La adherencia implementada (promedio de 7 días con umbrales 80 % / 60 %) **no coincide** con la HU-2.02, que pide una máquina de estados por días consecutivos. Se corrige en el Sprint 2.
- La base de datos estaba en **modo de prueba**, con vencimiento el **18-dic-2026**, y sin aislamiento entre usuarios (TC-INTEG-05, P1).

---

## Sprint 1 — Seguridad y núcleo del plan de pruebas (semana del 7 de diciembre de 2026)

**Objetivo:** cerrar los casos P1 que fallaban por detalles y proteger los datos antes del vencimiento del modo de prueba.

### 1. Reglas de seguridad de Firestore — TC-INTEG-05 (P1)
**Qué:** se escribió `firestore.rules` (versionado en el repositorio, junto a `firebase.json` y `.firebaserc` para publicarlo con la CLI).

| Colección | Quién lee | Quién escribe |
|---|---|---|
| `users/{uid}` | El dueño y su nutricionista. Un nutricionista solo puede *listar* pacientes sin nutricionista o propios. | El dueño crea su cuenta (paciente siempre pendiente; nutricionista con código de 6 dígitos) y solo cambia su nombre y peso. El nutricionista asocia a un paciente pendiente y edita metas y dieta de sus pacientes. |
| `consumo/{uid}/diario/{fecha}` | El paciente y su nutricionista | Solo el paciente; valida formato de fecha, campos permitidos y totales no negativos |
| `expedientes/{uid}` | El paciente y su nutricionista | El nutricionista dueño; el paciente solo sus campos de seguimiento |
| `planes/{id}` | El nutricionista dueño y el paciente del plan | Solo el nutricionista del paciente; macros deben sumar 100 % y kcal entre 800 y 6.000 |
| Todo lo demás | Nadie | Nadie |

**Por qué:** en modo de prueba cualquier persona con la configuración de la app podía leer o borrar toda la base. Además, el modo de prueba vencía el 18-dic-2026 y, desde esa fecha, la app dejaría de funcionar.

**Decisiones:**
- Por privacidad, la búsqueda de pacientes solo devuelve pacientes *sin* nutricionista o propios. Si el paciente es de otro profesional, el mensaje no revela que existe. `buscarPacientePorEmail` ahora filtra por `profesionalUid`, como exige la regla.
- Se separaron los permisos `get` y `list` en expedientes y planes para que las consultas por colección sean válidas.
- Nadie puede cambiar su propio rol, estado ni nutricionista; tampoco borrar documentos.

**Archivos:** `firestore.rules`, `firebase.json`, `.firebaserc`, `src/services/firestoreService.ts`, `src/screens/pro/Users.tsx`, `tests/reglas.test.ts`.

**Pruebas automáticas:** `tests/reglas.test.ts` tiene 25 casos con 39 aserciones en 6 grupos: registro, perfil, búsqueda y asociación, consumo, expedientes y planes. Se ejecutan contra el emulador del `docker-compose.yml` con `npm run test:reglas`. Adelanta parte de TC-AUTO-02.

### 2. Bloqueo por plataforma con mensaje exacto — TC-FUNC-13 y TC-FUNC-14 (P1)
**Qué:**
- `AuthService.login` recibe el rol permitido. Si no coincide, cierra la sesión de inmediato y muestra el mensaje exacto de la HU-3.01:
  - Móvil: *"Esta aplicación es exclusiva para pacientes. Por favor, inicie sesión desde la plataforma web."*
  - Web: *"Esta página es exclusiva para profesionales. Por favor, inicie sesión desde la aplicación móvil."*
- Si la sesión se restaura en la plataforma equivocada, `App.tsx` hace lo mismo.
- Las credenciales inválidas muestran un mensaje genérico ("Correo o contraseña incorrectos.") que no revela si el correo existe.
- Se retiró la pantalla `PlataformaIncorrecta`, que dejaba la sesión abierta.

**Por qué:** el criterio del caso exige el texto idéntico y que no quede sesión tras el bloqueo.

**Archivos:** `src/services/authService.ts`, `App.tsx`, `src/screens/auth/Login.tsx`, `src/screens/shared.tsx`, `src/screens/index.tsx`; se eliminó `src/screens/auth/PlataformaIncorrecta.tsx`.

### 3. Regla de desviación calórica ±5 % — TC-FUNC-07, TC-FUNC-08 (P1) y TC-USAB-02
**Qué:**
- Se creó el módulo de dominio `src/domain/reglasPlan.ts`, lógica pura sin Firebase ni React.
- La desviación se calcula como |suma − meta| / meta × 100, con 2 decimales. Exactamente 5,00 % se acepta.
- En el constructor de dietas:
  - cada día fuera de tolerancia se marca con ⚠ y su porcentaje;
  - aparece una advertencia con `role="alert"` y `aria-live="assertive"`;
  - el botón "Guardar dieta" queda deshabilitado (`aria-disabled`).
- Se agregó la propiedad opcional `disabled` al botón compartido, `src/components/index.tsx`.

**Por qué:** antes se usaba ±10 % y no se bloqueaba el guardado. El módulo de dominio queda listo para reutilizarse en la Cloud Function `guardarPlan` (Sprint 2) y para pruebas con tablas (TC-AUTO-01).

**Verificación con los valores límite del plan:** 2.064 → 3,2 % acepta · 2.100 → 5,0 % acepta · 1.900 → 5,0 % acepta · 2.000 → 0 % acepta · 2.168 → 8,4 % rechaza · 2.101 → 5,05 % rechaza · 1.899 → 5,05 % rechaza. **7/7 correctos.**

**Pendiente (Sprint 2):** la revalidación en servidor (`FAILED_PRECONDITION` / `DESVIACION_CALORICA_EXCEDIDA`) y la notificación push.

### 4. Registro de consumo atómico — TC-INTEG-03 (P1)
**Qué:** `ConsumoService.agregarAlimento` ahora hace una sola escritura: `arrayUnion` para el registro e `increment` para los cuatro totales, con `merge`. Ya no lee el documento antes.

**Por qué:** con "leer, sumar y escribir", dos registros simultáneos (dos dispositivos o doble toque) podían perder calorías.

**Archivo:** `src/services/firestoreService.ts`.

### 5. Formulario manual de alimento y manejo de errores del catálogo — TC-FUNC-01 a 04, TC-INTEG-07
**Qué:**
- **Formulario manual** (`src/screens/mobile/FormularioAlimento.tsx`): nombre, kcal y macros, con el error junto a cada campo. La validación vive en `src/domain/validarAlimento.ts`:
  - nombre obligatorio;
  - kcal de 0 a 5.000;
  - macros ≥ 0 y ≤ 1.000 g;
  - acepta coma decimal;
  - rechaza texto y negativos.
- **Producto inexistente** en todas las fuentes: el escáner abre el formulario con el código precargado y no crea ningún registro hasta confirmar.
- **Catálogo caído** (sin red, timeout, HTTP 5xx/429 o JSON roto): se muestra *"No se pudo consultar el catálogo…"* y se ofrece el ingreso manual.
- **Reintentos:** ante 5xx/429 hay 2 reintentos con espera exponencial de 1 s y 2 s. El timeout se mantiene en 6 s.
- **Adapter de Open Food Facts:** conserva 1 decimal en los macros (el yogur del plan, 4,5 / 6,5 / 3,5 g, ya no se redondea) y nunca deja pasar NaN ni negativos.
- **Catálogo local** (`src/services/catalogoLocal.ts`): capa previa a Open Food Facts con el fixture del plan, EAN 7801234567894 "Galletas de avena 30 g" (130 kcal, P 2, C 21, G 4). En el Sprint 3 se reemplaza por SQLite.

**Verificación con los datos de TC-FUNC-04:**
- Caso válido: "Pechuga de pollo 100 g", 165 kcal.
- Nombre vacío, kcal −1, proteína −0,1, "abc" y 5.001: rechazados.
- "12,5", 5.000 y 0 kcal / 0 g: aceptados.
- Adapter con el yogur y con datos corruptos: correcto.
- **11/11 correctos.**

### 6. Seed alineado con el plan de pruebas
**Qué:**
- Se agregaron las cuentas de los fixtures:
  - `profesional_test@qa.nutrap.test`;
  - `profesional_sin_pacientes@qa.nutrap.test`;
  - `paciente_test@qa.nutrap.test`: meta 2.000 kcal (P 150 / C 200 / G 67), ayer 1.800 kcal, hoy sin registros;
  - `paciente_ajeno@qa.nutrap.test`.
- El seed ahora es **idempotente**: solo crea los perfiles que faltan, porque las reglas no permiten sobrescribirlos. Si un paciente "pendiente" ya fue asociado en una prueba anterior, el seed lo avisa.
- Nuevos comandos: `npm run seed` y `npm run test:reglas`. Dependencias de desarrollo: `tsx`, `@firebase/rules-unit-testing` y `@types/node`.

**Archivos:** `scripts/seed.ts`, `package.json`.

### Verificación realizada en el Sprint 1
- `tsc` en modo estricto con las versiones exactas del proyecto (RN 0.88.1, React 19.3, TS 6.0.3, Firebase 12): sin errores.
- Pruebas con tablas de las reglas de dominio: 18/18 correctas (7 de desviación + 11 de alimentos y adapter).
- Vista previa renderizada de Login (mensaje exacto), formulario manual (errores por campo) y constructor bloqueado. Se confirmó el `aria-live="assertive"` y el `aria-disabled` del botón.

### Pendiente de verificar (requiere el entorno de la usuaria)
- [ ] Publicar `firestore.rules` en Firebase Console **antes del 18-dic-2026**.
- [ ] `npm install` (nuevas dependencias de desarrollo).
- [ ] `docker-compose up -d` y `npm run test:reglas`: las pruebas de reglas no se pudieron ejecutar en el entorno de desarrollo porque la red bloqueaba la descarga del emulador.
- [ ] `npm run seed` y prueba de los flujos reales con las reglas publicadas.

### Deuda técnica y riesgos registrados
- El paciente todavía escribe `adherencia` y `estado` de su propio expediente (se calcula en el cliente). Pasa a la Cloud Function `calcularAdherencia` en el Sprint 2 y entonces se quita ese permiso.
- El rol se lee desde Firestore en cada regla (`get()`); en el Sprint 2 conviene pasarlo a un *custom claim* del token (TC-INTEG-06).
- Cualquier nutricionista puede listar nombre y correo de pacientes **sin** nutricionista (necesario para asociarlos). Una alternativa más privada sería un flujo de invitación por código (TC-FUNC-11).
- El código de 6 dígitos del nutricionista no se valida contra ninguna fuente oficial.
- El catálogo local es una lista fija; SQLite y la operación sin conexión quedan para el Sprint 3.

### Estado del plan de pruebas al cierre del Sprint 1
| Situación | Casos |
|---|---|
| Ejecutables manualmente | TC-FUNC-01, 02, 03, 04, 05, 06, 13 · TC-INTEG-03 · TC-USAB-01, 03, 04 |
| Ejecutables en parte | TC-FUNC-07 y 08 (interfaz sí; servidor y push en el Sprint 2) · TC-FUNC-14 (falta la validación por *claim* en servidor; la web no usa rutas URL) · TC-INTEG-05 (reglas listas; falta ejecutar las pruebas en el emulador) · TC-INTEG-07 (falta prueba con servidor simulado) · TC-NF-01 (falta apagado de cámara a los 30 s) |
| Pendientes | TC-FUNC-09, 10, 11, 12, 15 · TC-INTEG-01, 02, 04, 06, 08 · TC-USAB-02 (Axe/teclado completo) · TC-AUTO-01 a 05 · TC-NF-02, 03, 04 |

---

## Sprint 2 — Lógica de dominio y pruebas automáticas (semana del 7 de diciembre de 2026)

**Objetivo:** que la adherencia cumpla la HU-2.02, automatizar las pruebas y dejar la base del servidor (Cloud Functions) y la integración continua.

### 1. Adherencia como máquina de estados — HU-2.02, TC-FUNC-09 y TC-FUNC-10
**Qué:**
- Se reemplazó el cálculo anterior (promedio de 7 días con umbrales 80 % / 60 %, que no cumplía la HU) por `src/domain/adherencia.ts`, que es lógica pura.
- **Fórmula diaria** (Apéndice A del plan): kcal consumidas / meta × 100.
- **Transiciones**, siempre por días consecutivos:

| Desde | Hacia | Condición |
|---|---|---|
| Óptimo | Riesgo | < 70 % durante 3 días |
| Óptimo o Riesgo | Crítico → Intervención Requerida | < 50 % durante 5 días (escala una sola vez) |
| Riesgo, Crítico o Intervención Requerida | Óptimo | > 80 % durante 3 días |
| Onboarding | Óptimo | primer día completo con registros |

- Los umbrales son estrictos: 70,0 % no es "bajo 70 %" y 80,0 % no es "sobre 80 %".
- Cada transición queda registrada en el expediente (`transiciones`) con su fecha, su motivo y los valores que la originaron.
- **Reinicio de métricas:** al asignar un plan nuevo, el expediente guarda `metricasDesde = hoy`. Un paciente con datos vuelve a Óptimo; uno nuevo sigue en Onboarding.
- **Recálculo idempotente** (`ExpedienteService.recalcularAdherencia`): siempre parte desde `metricasDesde` con `estadoInicial` y evalúa hasta ayer. Se ejecuta en tres lugares:
  - la app del paciente, al registrar comida;
  - el portal, al abrirse, si un expediente no está evaluado hasta ayer;
  - la Cloud Function nocturna, cuando se despliegue.
- El **porcentaje del portal** es el promedio de los últimos 7 días con registro, topando cada día en 100 %. Se calcula aparte del estado, para no perder la referencia al reiniciar las métricas.
- **Registro del sistema** del portal: muestra las transiciones de los últimos 7 días (alerta si empeora, logro si vuelve a Óptimo) y un aviso permanente mientras un paciente está en Intervención Requerida.
- **Seed:** las métricas de demostración parten antes del historial, así que Sofía (3 días < 70 %) queda en Riesgo y Diego (5 días < 50 %) en Intervención Requerida, ambos *calculados* por la máquina de estados.

**Supuestos (registrar en el Apéndice A del plan, a confirmar con el equipo):**
1. Se usa la fórmula diaria del plan tal cual. Con ella, comer más que la meta cuenta como adherencia ≥ 100 %.
2. **Un día sin registros corta la racha**, en vez de contar como 0 %. Así no se escala a un paciente que solo olvidó registrar. La falta de registros se alerta aparte (48 h sin registros).
3. La evaluación mira como máximo 60 días hacia atrás, para acotar lecturas.

**Archivos:**
- Nuevo: `src/domain/adherencia.ts`.
- Modificados: `src/types/models.ts`, `src/services/firestoreService.ts`, `src/screens/pro/usePacientesEnVivo.ts`, `src/screens/pro/ProDashboard.tsx`, `scripts/seed.ts`.
- `firestore.rules`: el paciente puede escribir `transiciones` y `evaluadoHasta`, pero no reiniciar sus métricas. **Hay que volver a publicarlas.**

### 2. Jest y pruebas unitarias dirigidas por tablas — TC-AUTO-01
**Qué:** Jest 30 con `@swc/jest`, que transforma TypeScript sin depender de su versión (el proyecto usa TS 6). Se escribieron 74 pruebas en `tests/unit/`:

| Archivo | Cubre |
|---|---|
| `adherencia.test.ts` | Secuencias A, B, C y D de TC-FUNC-09 · escalamiento de 4 vs 5 días y límite 49,9 / 50,0 % de TC-FUNC-10 · recuperación 85 % vs 80 % exacto · Onboarding · idempotencia (TC-INTEG-08) · serie diaria con cambio de mes · ventana de 60 días |
| `reglasPlan.test.ts` | Los 7 valores límite de desviación de TC-FUNC-07 y 08 · días fuera de tolerancia · formato chileno |
| `validarAlimento.test.ts` | Todos los datos de TC-FUNC-04 |
| `openFoodFacts.test.ts` | Mapeo del yogur de TC-FUNC-02 · datos corruptos sin NaN · 404, sin red, timeout, JSON roto, 400 · reintentos con espera exponencial de 1 s y 2 s ante 500 y recuperación tras un 429 (TC-INTEG-07, con red y reloj simulados) |

**Resultado:** 74/74 correctas. Cobertura: 94,0 % de sentencias, 94,9 % de ramas, 96,8 % de funciones y 99,3 % de líneas. El mínimo exigido es 80 %, y Jest falla si se baja de ahí.

### 3. Pruebas de reglas en Jest — TC-AUTO-02, TC-INTEG-05
**Qué:** `tests/reglas/reglas.test.ts` pasó de `node:test` a Jest (`jest.reglas.config.js`) y sumó 4 casos de adherencia: el paciente guarda su recálculo pero no reinicia sus métricas; el nutricionista recalcula, reinicia y lee el historial de su paciente, y otro nutricionista no puede. Total: 29 casos.

**Ejecución:** `npm run test:reglas` con el emulador de `docker-compose` o en GitHub Actions. En el entorno de desarrollo no se pudo ejecutar porque la red bloquea la descarga del emulador.

### 4. Cloud Functions — TC-INTEG-04, TC-INTEG-08
**Qué:** nueva carpeta `functions/` con TypeScript y Firebase Functions v2.
- **`guardarPlan`** (callable, INT-06): guarda la dieta del plan activo y **revalida en el servidor** la regla de ±5 %.
  - Comprueba que quien llama sea el nutricionista dueño del plan y que la dieta tenga la forma correcta.
  - Si la desviación supera la tolerancia, responde `failed-precondition` con el mensaje `DESVIACION_CALORICA_EXCEDIDA` y los detalles `{ desviacionPct, toleranciaPct, dias }`, como pide TC-FUNC-08.
  - Si todo está bien, devuelve `{ planId, estado, desviacionPct }`.
- **`calcularAdherencia`** (programada todos los días a las 00:15, hora de Chile): recalcula todos los expedientes con la misma máquina de estados. Es idempotente.
- **Dominio compartido:** `npm run build` copia `src/domain` y `src/types/models.ts` a `functions/src/compartido`, así el servidor valida exactamente igual que la app.
- **Interruptor en la app:** `src/config/funciones.ts` tiene `USAR_CLOUD_FUNCTIONS = false`. Mientras esté apagado, la app valida en el cliente y las reglas protegen los datos. Al desplegar las funciones se cambia a `true` y el constructor de dietas guarda a través de `guardarPlan`.
- `firebase.json` incluye la configuración de las funciones y de los emuladores (Firestore, Functions y UI).

**Decisión:** las funciones quedan escritas pero no desplegadas, porque desplegarlas requiere el **plan Blaze** (pago por uso, con cuota gratuita). Está pendiente que el equipo decida si lo activa. Sin Blaze se pueden probar en el emulador con `cd functions && npm run serve`.

**Pendiente (Sprint 3):** notificaciones push al paciente (plan actualizado) y al nutricionista (Intervención Requerida).

### 5. ESLint, Prettier y GitHub Actions — TC-AUTO-05, RNF-12
**Qué:**
- **ESLint** con la configuración oficial de Expo (`eslint.config.js`). Encontró 13 errores y 7 advertencias de las reglas del React Compiler, que se corrigieron:
  - el anillo leía una referencia durante el render, y ahora el valor animado vive en el estado;
  - tres componentes reiniciaban su estado dentro de un efecto, y ahora se reinician con `key` o asociando el dato a su fecha;
  - había comillas sin escapar en JSX;
  - había imports sin usar.

  Resultado: **0 problemas**.
- **ESLint se mantiene en la versión 9.** La 10 rompe el plugin de React que trae `eslint-config-expo` 58 (`getFilename is not a function`).
- **Prettier** (`.prettierrc.json`) solo se aplica al código nuevo (dominio, pruebas y funciones), para no reescribir el código existente del equipo.
- **TypeScript 6** cambió el valor por defecto de `types` a vacío, así que se declararon `node` y `jest` en `tsconfig.json` y se excluyó `functions/`.
- **`.github/workflows/ci.yml`** tiene tres trabajos en cada Pull Request:
  1. Tipos, lint, formato y pruebas unitarias con cobertura.
  2. Reglas de Firestore con el emulador oficial (Java 21 + firebase-tools).
  3. Compilación de las Cloud Functions.
- Nuevos comandos: `npm run typecheck | lint | formato | test | test:cobertura | test:reglas | calidad`. El README se actualizó con los comandos y la estructura.

### Verificación realizada en el Sprint 2
- Instalación limpia (`npm install` desde cero) y `npm run calidad`: tipos, lint, formato y 74 pruebas, todo correcto.
- `tsc` en modo estricto sobre toda la app, pruebas y seed: 0 errores.
- Cloud Functions: compilación desde cero igual que en CI. El módulo carga y registra `guardarPlan` como callable y `calcularAdherencia` como programada (`15 0 * * *`, America/Santiago).
- Workflow de CI: YAML válido, con 3 trabajos.
- Vista previa renderizada del anillo (sin errores de consola) y del portal con transiciones en el registro del sistema.

### Pendiente de verificar (requiere el entorno de la usuaria o GitHub)
- [ ] Publicar de nuevo `firestore.rules` (cambió el permiso de seguimiento del paciente).
- [ ] `npm install` y hacer commit de `package-lock.json` actualizado (CI usa `npm ci`).
- [ ] Subir la rama a GitHub y revisar que los 3 trabajos de CI pasen, incluidas las pruebas de reglas.
- [ ] `npm run seed` y comprobar en el portal que Sofía queda en Riesgo y Diego en Intervención Requerida.
- [ ] Decidir el plan Blaze para desplegar las Cloud Functions.

### Estado del plan de pruebas al cierre del Sprint 2
| Situación | Casos |
|---|---|
| Automatizados y aprobados | TC-AUTO-01 · TC-FUNC-04 (validación) · TC-FUNC-09 y 10 (transiciones) · TC-INTEG-07 · lógica de TC-FUNC-07 y 08 · idempotencia de TC-INTEG-08 |
| Automatizados, pendientes de su primera ejecución en CI | TC-INTEG-05 · TC-AUTO-02 (reglas) · TC-AUTO-05 |
| Ejecutables manualmente | TC-FUNC-01, 02, 03, 05, 06, 13 · TC-INTEG-03 · TC-USAB-01, 03, 04 |
| Código listo, falta desplegar o emular | TC-INTEG-04 (guardarPlan) · TC-INTEG-08 (función programada) |
| Pendientes | Notificaciones de TC-FUNC-07 y 10 · TC-FUNC-11, 12, 14 (claim) y 15 · TC-INTEG-01, 02 y 06 · TC-USAB-02 (Axe) · TC-AUTO-03 y 04 · TC-NF-01 a 04 |

### Deuda técnica registrada
- Mientras las funciones no estén desplegadas, el paciente sigue escribiendo su propio estado de adherencia (validado por las reglas solo en los campos permitidos). Al desplegarlas, conviene quitarle ese permiso.
- El rol sigue leyéndose con `get()` en las reglas; el *custom claim* queda para el Sprint 3 (TC-INTEG-06).
- Prettier todavía no se aplica al código antiguo; se puede formatear todo en un commit aparte cuando el equipo lo acuerde.

## Cierre previo a la defensa — Reportes reales, métricas y accesibilidad (9 de diciembre de 2026)

Antes de la defensa (10 y 11 de diciembre) se revisó el proyecto contra la planificación del ramo. Lo más visible era que la pantalla REPORTES mostraba datos inventados. También faltaba evidencia de las semanas 15 y 16 (instrumentación, accesibilidad). Las reglas del Sprint 2 ya estaban publicadas.

### 1. REPORTES con datos reales
- **Antes:** cifras fijas en el código («1,492 pacientes», «84,5 %», vitaminas) y un botón de PDF que no hacía nada.
- **Ahora:** todo se calcula de los pacientes del nutricionista:
  - indicadores de pacientes activos, adherencia promedio, pacientes en alerta y cuántos registraron hoy;
  - tendencia de adherencia diaria de la cohorte en los últimos 14 días, con color según el umbral (≥ 80 % lima, ≥ 60 % amarillo, menor rojo);
  - distribución de pacientes por estado de la máquina de adherencia;
  - cumplimiento de proteína, carbohidratos y grasas de los últimos 7 días frente al plan activo.
- Se quitó el botón de PDF (fuera de alcance) y se agregó ACTUALIZAR. Las vitaminas se quitaron porque la app no registra micronutrientes.
- La lógica está en `src/domain/reportes.ts`, pura y con pruebas (`tests/unit/reportes.test.ts`). Si no hay datos muestra «sin datos», nunca valores inventados.
- Lee `consumo/{uid}/diario` de cada paciente con plan activo; las reglas ya permiten que el nutricionista lea a sus pacientes.

### 2. Instrumentación (semana 15 · TC-NF-01)
- `src/services/metricas.ts` mide la consulta de producto, el guardado del alimento, el escaneo completo y el guardado de agua.
- Los resultados se ven en **AJUSTES → RENDIMIENTO** (mediana, p95, máximo y errores) y en la consola de Metro.
- Percentiles en `src/domain/metricas.ts`, con pruebas.
- Medido en esta sesión: bundle web de 1,7 MB (419 KB con gzip) y bundle de Android de 3,4 MB.
- Detalle y protocolo en `docs/metricas.md`.

### 3. Accesibilidad (semana 15 · TC-USAB-01, TC-USAB-02 · RNF-10)
- Áreas táctiles de 48 dp en todos los controles pequeños, sin cambiar el diseño (`hitSlop`).
- Etiquetas y roles para lectores de pantalla: anillo de calorías como barra de progreso, flechas de día, pestañas, campos de login y registro, linterna, interruptores y tarjetas de macros.
- Mensajes de error y éxito anunciados automáticamente.
- Contraste medido con WCAG: todos los colores cumplen salvo el gris tenue `#666` (2,7 a 3,2:1). No se cambió porque la paleta es del diseño; queda registrado.

### 4. Cámara con apagado automático (RNF-05)
- Tras 30 s sin escanear, la cámara y la linterna se apagan y aparece REANUDAR CÁMARA.

### Verificación
- `tsc` estricto: 0 errores · ESLint: 0 problemas · Prettier: OK en los archivos nuevos.
- **99 pruebas aprobadas** (antes 74), cobertura 95,4 % sentencias y 92,5 % ramas.
- Exportación de producción para web y Android compila sin errores.
- No se pudo abrir el portal con datos reales en este entorno (sin acceso a Firebase): la vista de REPORTES y la tarjeta de RENDIMIENTO deben revisarse en el ensayo.

### Pendiente para la usuaria
- [ ] Ensayar la demo: revisar REPORTES con `profesional_test` y llenar la tabla de rendimiento de `docs/metricas.md`.
- [ ] Commit y push de todo a `MAPA`, junto con los pasos pendientes del Sprint 2.
- [ ] Decidir si se ajusta el gris tenue de la paleta.

## Cierre de alcance de la Entrega 1 (10 de diciembre de 2026, madrugada)

Se compararon las historias de usuario y los casos de uso de la Entrega 1 con lo implementado. HU-1.01, 1.02, 1.03 y 3.01 estaban completas. Faltaban la gestión de expedientes (HU-2.03), el reporte PDF, la edición de perfil y la sesión persistente. Se implementó todo lo que no requiere servidor propio ni plan Blaze.

### 1. HU-2.03 · Gestión de expedientes
- **Antes:** el expediente solo se creaba al asociar al paciente, con peso y talla en 0, y nadie podía editarlo.
- **Ahora:** en USUARIOS cada paciente tiene el botón EXPEDIENTE. Abre un formulario para registrar un control:
  - peso, talla y cintura (opcional);
  - notas del control;
  - IMC calculado en vivo con la clasificación de la OMS.
- Al guardar se actualiza el expediente, el peso queda en un historial (se muestran los últimos 5 controles) y **se vuelve a calcular la adherencia**, como pide el segundo escenario de la HU.
- **Invitación por correo:** si el correo buscado no tiene cuenta, aparece ENVIAR INVITACIÓN. Abre el correo del nutricionista con un mensaje listo (enlace `mailto:`), sin servidor de correo. Se eligió así porque enviar desde el sistema requiere una Cloud Function o un servicio externo.
- La lista de pacientes muestra el IMC junto al peso.
- Validaciones en `src/domain/expediente.ts`:
  - peso de 25 a 300 kg, talla de 100 a 250 cm, cintura de 40 a 200 cm, notas de hasta 500 caracteres;
  - detecta el error típico de escribir la talla en metros.
- Pruebas: `tests/unit/expediente.test.ts`.
- Archivos: `src/screens/pro/EditorExpediente.tsx` (nuevo), `Users.tsx`, `ExpedienteService.actualizarAntropometria`, tipo `ExpedientePaciente` (cintura, notas, antropometriaFecha, historialPeso).

### 2. Reporte PDF (caso de uso «Generar Reportes PDF»)
- Botón **DESCARGAR PDF** en REPORTES (solo en el portal web). Arma un documento imprimible con fondo blanco:
  - indicadores de la cohorte;
  - gráfico de adherencia de 14 días;
  - pacientes por estado y cumplimiento de macros;
  - tabla por paciente con estado, adherencia, meta, peso, IMC y último registro.
- Se abre el diálogo de impresión del navegador y se elige «Guardar como PDF».
- Se descartó una librería de PDF (más peso en el bundle) y generarlo en el servidor (requiere Blaze). Cumple el requisito de menos de 2 segundos porque se arma en el navegador.
- Archivos: `src/domain/reporteImprimible.ts` (lógica pura, escapa los nombres) con `tests/unit/reporteImprimible.test.ts`, y `src/screens/pro/imprimir.ts` (iframe oculto, para que no lo bloquee el bloqueador de ventanas emergentes).
- Verificado convirtiendo un reporte de ejemplo a PDF con Chrome: cabe en una página carta.

### 3. Sesión persistente (gestor de sesiones)
- **Antes:** en el celular la sesión de Firebase quedaba solo en memoria, y el paciente tenía que iniciar sesión cada vez que abría la app.
- **Ahora:** en Android e iOS se usa `initializeAuth` con `getReactNativePersistence(AsyncStorage)`.
  - Metro elige `src/config/crearAuth.native.ts` en el celular y `crearAuth.ts` en la web y en el seed (Node), que siguen con `getAuth`.
  - El tipo de `getReactNativePersistence` se declaró en `src/types/firebase-rn.d.ts`, porque los tipos públicos de Firebase no lo incluyen.
- Dependencia nueva: `@react-native-async-storage/async-storage` 2.2.0 (la versión de Expo SDK 58).
- Verificado con `expo export --platform android`: el bundle usa la versión React Native de `@firebase/auth`, una sola copia.

### 4. Gestionar perfil y ajustes
- **EDITAR PERFIL** ya no lleva a Ajustes: abre un formulario para cambiar el nombre (de 2 a 80 caracteres). El perfil muestra el peso actual.
- El nombre también se copia al expediente para que el nutricionista lo vea actualizado. Para eso las reglas permiten que el paciente cambie `nombre` en su expediente, sin dejarlo vacío.
- En AJUSTES, el modo claro y las notificaciones push aparecen deshabilitados con el texto «Próximamente», porque no están implementados. Se quitaron las flechas «›» de unidades e idioma, que daban a entender que se podían tocar.

### Reglas de Firestore
- Cambio: el paciente puede actualizar `nombre` en su expediente (no vacío, máximo 80 caracteres).
- 2 casos nuevos en `tests/reglas/reglas.test.ts`, que suman 31: cambio de nombre y control antropométrico solo del nutricionista.
- **Hay que volver a publicar `firestore.rules`.** Si no se publica, todo funciona igual, pero el nombre editado no llega al portal.

### Verificación
- `tsc` estricto: 0 errores · ESLint: 0 problemas · Prettier: OK.
- **129 pruebas aprobadas** (8 suites). Cobertura: 94,5 % sentencias, 91,9 % ramas, 97,2 % funciones, 99,2 % líneas.
- La exportación de producción compila en web y en Android.
- No se probó contra Firebase real desde este entorno: hay que revisar en el ensayo el formulario de expediente, la invitación, el PDF, la edición de nombre y la sesión persistente (cerrar la app y volver a abrirla).

### Pendiente para la usuaria
- [ ] `npm install` (instala AsyncStorage) y commit del `package-lock.json`. **Sin esto la app del celular no compila.**
- [ ] Publicar `firestore.rules`.
- [ ] Ensayar los flujos nuevos.

### Queda fuera del alcance (trabajo futuro)
- **Notificaciones push** (HU-2.01 y HU-2.02): no funcionan en Expo Go desde SDK 53. Requieren una build propia (EAS) y una Cloud Function. Mientras tanto, el paciente recibe los cambios del plan en tiempo real y el nutricionista ve las alertas en el panel.
- **Envío automático del correo de invitación**: necesita servidor; se usa el correo del nutricionista.
- **Cloud Functions desplegadas y `calcularMetricas`**: requieren el plan Blaze.
- **SQLite sin conexión, modo claro e idiomas.**

## Sprint 3 — Expedientes, sesión, E2E y accesibilidad *(planificado)*
- Expediente desde el portal (peso, talla, IMC) e invitación simulada (TC-FUNC-11, 12).
- Sesión persistente en `expo-secure-store` (TC-INTEG-06).
- Playwright para el portal (TC-AUTO-03).
- ~~Accesibilidad: botones de 48 dp, etiqueta del anillo y apagado de la cámara a los 30 s~~ (hecho el 9 de diciembre; falta la revisión con Axe, TC-USAB-02).
- Si alcanza el tiempo: PDF, SQLite sin conexión y notificaciones push.
