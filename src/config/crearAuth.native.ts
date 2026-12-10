/**
 * Android/iOS: sesión persistente.
 *
 * Sin esto, Firebase Auth en React Native guarda la sesión solo en memoria y
 * el paciente tiene que volver a iniciar sesión cada vez que cierra la app.
 * getReactNativePersistence solo existe en la versión para React Native del SDK;
 * por eso se importa desde @firebase/auth (Metro y TypeScript eligen esa versión
 * por la condición "react-native", ver expo/tsconfig.base).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FirebaseApp } from 'firebase/app';
import { initializeAuth, getReactNativePersistence, type Auth } from '@firebase/auth';

export function crearAuth(app: FirebaseApp): Auth {
  return initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
}
