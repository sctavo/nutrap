// Hook: pacientes del profesional en tiempo real
import { useState, useEffect } from 'react';
import { ExpedienteService, fechaHace } from '../../services/firestoreService';
import type { ExpedientePaciente } from '../../types/models';

/** Expedientes ya recalculados en esta sesión (evita repetir lecturas) */
const recalculados = new Set<string>();

/**
 * Pacientes del profesional en tiempo real (se actualiza cuando un paciente
 * registra comida). Si un expediente no fue evaluado hasta ayer —por ejemplo,
 * el paciente no abrió la app—, el portal recalcula su adherencia. Cuando la
 * Cloud Function calcularAdherencia esté desplegada, esto casi nunca ocurrirá.
 */
export function usePacientesEnVivo(profesionalUid: string) {
  const [pacientes, setPacientes] = useState<ExpedientePaciente[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => ExpedienteService.escucharPorProfesional(profesionalUid, d => {
    setPacientes(d.sort((a, b) => a.nombre.localeCompare(b.nombre)));
    setLoading(false);
    const ayer = fechaHace(1);
    d.filter(p => p.evaluadoHasta !== ayer && !recalculados.has(p.uid)).forEach(p => {
      recalculados.add(p.uid);
      ExpedienteService.recalcularAdherencia(p.uid).catch(e => console.warn('No se pudo recalcular la adherencia de', p.nombre, e));
    });
  }), [profesionalUid]);
  return { pacientes, loading };
}
