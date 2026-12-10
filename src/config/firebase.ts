/**
 * src/config/firebase.ts
 * ──────────────────────
 * Inicialización de Firebase para Nutrap.
 *
 * ⚠️  ANTES DE USAR: reemplaza los valores de firebaseConfig con los de
 *     tu proyecto en Firebase Console → Configuración del proyecto → "Tu aplicación".
 */
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { crearAuth } from './crearAuth';

const firebaseConfig = {
  apiKey: "AIzaSyDyrLzv0jBgQSwIJY-s-YBEfhis7QDWzhc",
  authDomain: "nutrap-9440b.firebaseapp.com",
  projectId: "nutrap-9440b",
  storageBucket: "nutrap-9440b.firebasestorage.app",
  messagingSenderId: "1001040633606",
  appId: "1:1001040633606:web:607f08e709d42aa3e8c887",
  measurementId: "G-DK3QLTJYS5"
};

const app = initializeApp(firebaseConfig);

/**
 * Firebase Authentication.
 * En el celular la sesión se guarda en AsyncStorage (crearAuth.native.ts), así
 * el paciente no tiene que volver a iniciar sesión cada vez que abre la app.
 */
export const auth = crearAuth(app);

/** Cloud Firestore */
export const db = getFirestore(app);
