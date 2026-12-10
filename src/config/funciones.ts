/**
 * src/config/funciones.ts — Cloud Functions de Nutrap
 * ───────────────────────────────────────────────────
 * Mientras el proyecto no tenga las funciones desplegadas (requiere el plan
 * Blaze), la app valida en el cliente y las reglas de Firestore protegen los
 * datos. Al desplegar `functions/`, cambia USAR_CLOUD_FUNCTIONS a true:
 *   · el constructor de dietas guardará a través de guardarPlan, que
 *     revalida la desviación ±5 % en el servidor (HU-2.01, TC-INTEG-04).
 */
import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import type { DietaSemanal } from '../types/models';

export const USAR_CLOUD_FUNCTIONS = false;

const funciones = () => getFunctions(getApp());

export interface RespuestaGuardarPlan {
  planId: string;
  estado: string;
  desviacionPct: number;
}

export const llamarGuardarPlan = (planId: string, dieta: DietaSemanal) =>
  httpsCallable<{ planId: string; dieta: DietaSemanal }, RespuestaGuardarPlan>(funciones(), 'guardarPlan')({ planId, dieta });
