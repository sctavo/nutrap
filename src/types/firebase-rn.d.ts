/**
 * Los tipos públicos de Firebase Auth no incluyen getReactNativePersistence,
 * aunque sí existe en la versión para React Native que usa Metro en el celular.
 * Se declara aquí para poder usarla en src/config/crearAuth.native.ts.
 */
import type { Persistence } from 'firebase/auth';

declare module '@firebase/auth' {
  export function getReactNativePersistence(storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  }): Persistence;
}
