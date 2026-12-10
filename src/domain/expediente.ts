/**
 * HU-2.03 · Expediente del paciente: validación de los datos antropométricos,
 * IMC y texto de la invitación por correo. Lógica pura (sin Firebase).
 */
import { leerNumero } from './validarAlimento';

export interface EntradaExpediente {
  peso: string; // kg
  altura: string; // cm
  cintura: string; // cm, opcional
  notas: string;
}

export interface ExpedienteValido {
  peso: number;
  altura: number;
  /** 0 = no se midió */
  cintura: number;
  notas: string;
}

export type ErroresExpediente = Partial<Record<keyof EntradaExpediente, string>>;

// Rangos razonables para un adulto; fuera de esto casi seguro es un error de tipeo
export const PESO_MIN = 25;
export const PESO_MAX = 300;
export const ALTURA_MIN = 100;
export const ALTURA_MAX = 250;
export const CINTURA_MIN = 40;
export const CINTURA_MAX = 200;
export const NOTAS_MAX = 500;

function enRango(texto: string, min: number, max: number, unidad: string, obligatorio: boolean): number | string {
  const v = leerNumero(texto, { obligatorio, max, unidad });
  if (typeof v === 'string') return v;
  if (v === 0 && !obligatorio) return 0;
  if (v < min) return `Mínimo ${min} ${unidad}.`;
  return v;
}

export function validarExpediente(
  e: EntradaExpediente,
): { ok: true; valor: ExpedienteValido } | { ok: false; errores: ErroresExpediente } {
  const errores: ErroresExpediente = {};
  const peso = enRango(e.peso, PESO_MIN, PESO_MAX, 'kg', true);
  const altura = enRango(e.altura, ALTURA_MIN, ALTURA_MAX, 'cm', true);
  const cintura = enRango(e.cintura, CINTURA_MIN, CINTURA_MAX, 'cm', false);
  const notas = e.notas.trim();

  if (typeof peso === 'string') errores.peso = peso;
  if (typeof altura === 'string') errores.altura = altura;
  if (typeof cintura === 'string') errores.cintura = cintura;
  if (notas.length > NOTAS_MAX) errores.notas = `Máximo ${NOTAS_MAX} caracteres (van ${notas.length}).`;

  if (Object.keys(errores).length) return { ok: false, errores };
  return { ok: true, valor: { peso: peso as number, altura: altura as number, cintura: cintura as number, notas } };
}

/** IMC = peso (kg) / talla (m)²; null si falta algún dato */
export function calcularImc(pesoKg: number, alturaCm: number): number | null {
  if (!(pesoKg > 0) || !(alturaCm > 0)) return null;
  const m = alturaCm / 100;
  return Math.round((pesoKg / (m * m)) * 10) / 10;
}

/** Clasificación de la OMS para adultos */
export function clasificarImc(imc: number): 'Bajo peso' | 'Normal' | 'Sobrepeso' | 'Obesidad' {
  if (imc < 18.5) return 'Bajo peso';
  if (imc < 25) return 'Normal';
  if (imc < 30) return 'Sobrepeso';
  return 'Obesidad';
}

export const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Invitación para un paciente que todavía no tiene cuenta. Se abre en el
 * cliente de correo del nutricionista (mailto:), así no se necesita un
 * servidor de correo propio.
 */
export function enlaceInvitacion(email: string, nombreNutricionista: string): string {
  const asunto = 'Te invito a Nutrap para tu seguimiento nutricional';
  const cuerpo = [
    'Hola:',
    '',
    `Soy ${nombreNutricionista}, tu nutricionista. Voy a hacer tu seguimiento con Nutrap, una app donde registras lo que comes (escaneando el código de barras o a mano) y yo veo tu avance.`,
    '',
    'Para empezar:',
    '1. Descarga Expo Go en tu celular y abre Nutrap con el enlace o código QR que te comparto en la consulta.',
    `2. Crea tu cuenta como paciente con este mismo correo (${email}).`,
    '3. Avísame cuando estés registrado/a y te agrego a mis pacientes.',
    '',
    'Saludos,',
    nombreNutricionista,
  ].join('\n');
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}
