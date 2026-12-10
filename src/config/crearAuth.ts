/**
 * Web (portal) y Node (scripts/seed.ts): getAuth ya guarda la sesión en el
 * navegador (IndexedDB) y en Node queda en memoria, que es lo que necesita el seed.
 * En Android/iOS, Metro usa crearAuth.native.ts en lugar de este archivo.
 */
import type { FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

export function crearAuth(app: FirebaseApp): Auth {
  return getAuth(app);
}
