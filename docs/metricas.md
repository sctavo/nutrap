# Métricas, instrumentación y accesibilidad — Nutrap

Evidencia para las semanas 14 a 16 del ramo (pruebas y métricas, instrumentación, UX y accesibilidad) y para los casos TC-NF-01, TC-NF-03, TC-USAB-01 y TC-USAB-02 del *Plan Maestro de Pruebas 2.0*.

Medido el 9 de diciembre de 2026 (pruebas actualizadas el 10 de diciembre).

## 1. Calidad del código (medido)

| Indicador | Valor | Meta del plan | Cómo se obtiene |
|---|---|---|---|
| Pruebas unitarias | **129 aprobadas de 129** (8 suites) | 100 % ejecutadas, > 95 % aprobadas | `npm test` |
| Cobertura del dominio y servicios | **94,5 %** sentencias · **91,9 %** ramas · **97,2 %** funciones · **99,2 %** líneas | ≥ 80 % | `npm run test:cobertura` |
| Pruebas de reglas de Firestore | 31 casos escritos | — | `npm run test:reglas` (requiere el emulador) |
| Errores de TypeScript (modo estricto) | **0** | 0 | `npm run typecheck` |
| Errores y advertencias de ESLint | **0** | 0 | `npm run lint` |

## 2. Tamaño de la aplicación (medido, TC-NF-03 · RNF-09)

| Indicador | Valor | Cómo se obtiene |
|---|---|---|
| Bundle web del portal | **1,7 MB** (419 KB comprimido con gzip) | `npx expo export --platform web` |
| Bundle JavaScript de Android (bytecode Hermes) | **3,4 MB** | `npx expo export --platform android` |

El límite de RNF-09 (≤ 45 MB) es para el instalable completo. Con Expo Go no se genera APK; el bundle de 3,4 MB es la parte propia de la app y deja margen amplio. Para medir el APK real hay que compilarlo con EAS Build.

## 3. Rendimiento en el dispositivo (instrumentado, TC-NF-01 · RNF-01)

La app mide cada operación crítica y muestra el resultado en **AJUSTES → RENDIMIENTO (ESTA SESIÓN)**: número de mediciones, mediana, percentil 95, máximo y errores. Cada medición también aparece en la consola de Metro como `[métrica] nombre 412 ms`.

| Métrica | Qué mide | Dónde |
|---|---|---|
| `consulta_producto` | Búsqueda del código: caché → catálogo local → Open Food Facts | `Scanner.tsx` |
| `guardado_registro` | Escritura atómica del alimento en Firestore (hasta que el servidor confirma) | `Scanner.tsx`, `FormularioAlimento.tsx` |
| `escaneo_a_registro` | Desde que la cámara lee el código hasta que el alimento queda guardado | `Scanner.tsx` |
| `guardado_agua` | Escritura de un vaso de agua | `AguaCard.tsx` |

Código: `src/services/metricas.ts` (registro en memoria) y `src/domain/metricas.ts` (percentiles, con pruebas en `tests/unit/metricas.test.ts`).

### Protocolo de medición (completar en el ensayo de la demo)

1. Abrir la app en el celular con la cuenta `paciente_test@qa.nutrap.test`, con wifi y luz normal.
2. Escanear 10 productos: 5 veces el código del catálogo local (7801234567894) y 5 productos reales con código de barras.
3. Registrar 3 alimentos a mano y agregar 3 vasos de agua.
4. Abrir AJUSTES y anotar los valores:

| Métrica | n | Mediana | p95 | Errores |
|---|---|---|---|---|
| `consulta_producto` | | | | |
| `guardado_registro` | | | | |
| `escaneo_a_registro` | | | | |
| `guardado_agua` | | | | |

Dispositivo: ______________________ · Red: ______________

**Cómo leerlo frente a RNF-01 (< 500 ms p95).** RNF-01 se refiere a la decodificación del código, que la hace la cámara nativa y no se puede medir desde JavaScript. Lo que sí controla la app es la consulta: con caché o catálogo local debería quedar muy bajo 500 ms; con Open Food Facts depende de la red (el adaptador corta a los 6 s y reintenta dos veces).

## 4. Batería y CPU (implementado, RNF-05)

La cámara del escáner **se apaga tras 30 segundos sin escanear** y muestra «CÁMARA EN PAUSA» con el botón REANUDAR CÁMARA. La linterna también se apaga. El consumo de CPU (≤ 15 %) no se midió; requiere el perfilador de Android Studio.

## 5. Accesibilidad (TC-USAB-01 · TC-USAB-02 · RNF-10)

### Corregido

| Problema | Corrección |
|---|---|
| Controles de 22 a 42 dp (flechas de día, avatar, ajustes, linterna, botones de agua y peso, enlaces) | Área táctil ampliada a **48 × 48 dp** con `hitSlop`, sin cambiar el diseño visible (`toque()` en `screens/mobile/ui.tsx`) |
| El anillo de calorías no se anunciaba | Se anuncia como barra de progreso: «Calorías consumidas: 1.250 de 2.000 kilocalorías, 63 por ciento de la meta» |
| Flechas «‹ ›» sin nombre | «Día anterior» y «Día siguiente», con estado deshabilitado |
| Barra inferior sin rol | Rol de pestañas con la pestaña activa marcada |
| Campos de login y registro sin etiqueta | Etiquetas para lector de pantalla en todos los campos |
| Mensajes de error y éxito silenciosos | Se anuncian solos (`accessibilityLiveRegion`) en agua, peso y escáner |
| Interruptores de ajustes y linterna sin nombre | Etiquetados; la linterna se anuncia como interruptor encendido o apagado |
| Tarjetas de macros | Se leen como «Proteína: 80 de 150 gramos» |

### Contraste de colores (medido con la fórmula WCAG 2.1, mínimo 4,5:1)

| Texto | Sobre fondo `#141414` | Sobre panel `#1e1e1e` | Sobre panel 2 `#252525` | Cumple |
|---|---|---|---|---|
| Blanco `#fff` | 18,4 | 16,7 | 15,3 | ✅ |
| Lima `#d4ff00` | 15,9 | 14,4 | 13,2 | ✅ |
| Amarillo `#ffc400` | 11,5 | 10,4 | 9,6 | ✅ |
| Gris medio `#a0a0a0` | 7,0 | 6,4 | 5,9 | ✅ |
| Rojo `#ff4d4d` | 5,6 | 5,1 | 4,7 | ✅ |
| Gris tenue `#666` | 3,2 | 2,9 | 2,7 | ❌ |
| Negro sobre lima (botones) | 18,1 | | | ✅ |

**Hallazgo pendiente:** el gris tenue (`C.dim`) no alcanza 4,5:1. Se usa en textos secundarios pequeños (fechas, «SIN DATOS», encabezados de tabla). No se cambió porque la paleta está definida por el diseño; la decisión queda para el equipo (por ejemplo, subirlo a `#909090`, que cumple 4,5:1 sobre los tres fondos). El código nuevo usa el gris medio.

### Pendiente
- Revisión automática con Axe o Lighthouse en el portal (TC-USAB-02).
- Prueba con TalkBack o VoiceOver en un dispositivo real.
- Prueba de usabilidad con usuarios y comparación antes y después (semana 16).
