# Nutrap

Plataforma de seguimiento nutricional: **app móvil para pacientes** (Expo) y **portal web para nutricionistas**, sobre Firebase (Auth + Firestore).

## Puesta en marcha

```bash
npm install
npm start          # app móvil (Expo Go)
npm run web        # portal web del nutricionista
npm run seed       # crea usuarios y datos de prueba (ver scripts/seed.ts)
```

## Calidad y pruebas

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | TypeScript sin emitir |
| `npm run lint` | ESLint (configuración de Expo) |
| `npm run formato` | Prettier sobre el código de dominio, pruebas y funciones |
| `npm test` / `npm run test:cobertura` | Pruebas unitarias del dominio (Jest), cobertura mínima 80 % |
| `npm run test:reglas` | Reglas de seguridad de Firestore; requiere el emulador (`docker-compose up -d`) |
| `npm run calidad` | Todo lo anterior salvo las reglas, como en CI |

GitHub Actions (`.github/workflows/ci.yml`) ejecuta estos pasos en cada Pull Request, más las pruebas de reglas con el emulador oficial y la compilación de las Cloud Functions.

## Estructura

```
src/domain/      Lógica pura (reglas de plan, adherencia, validación) — se prueba con Jest
src/services/    Acceso a Firebase y a Open Food Facts
src/screens/     auth/ (ambas plataformas) · mobile/ (paciente) · pro/ (nutricionista)
functions/       Cloud Functions guardarPlan y calcularAdherencia (requieren plan Blaze)
tests/           unit/ (Jest) · reglas/ (emulador de Firestore)
firestore.rules  Reglas de seguridad (publicar con: npx firebase deploy --only firestore:rules)
docs/bitacora.md Registro de cada sprint
```
