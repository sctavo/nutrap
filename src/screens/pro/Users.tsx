// Portal web — directorio y asociación de pacientes
import React, { useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, Linking } from 'react-native';
import { C, styles } from '../../constants/theme';
import { Title, Card, Button, Stat } from '../../components';
import { ExpedienteService, kcalDeHoy } from '../../services/firestoreService';
import type { UserProfile } from '../../types/models';
import { Aviso } from '../shared';
import type { ProProps } from '../shared';
import { usePacientesEnVivo } from './usePacientesEnVivo';
import { ProShell } from './ProShell';
import { EditorExpediente } from './EditorExpediente';
import { calcularImc, enlaceInvitacion, EMAIL_VALIDO } from '../../domain/expediente';

export function Users({ go, profesionalUid, nombre }: ProProps) {
  const { pacientes, loading } = usePacientesEnVivo(profesionalUid);
  const [email, setEmail] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [encontrado, setEncontrado] = useState<UserProfile | null>(null);
  const [aviso, setAviso] = useState<{ text: string; ok: boolean }>({ text: '', ok: false });
  const [asociando, setAsociando] = useState(false);
  /** Correo sin cuenta en Nutrap: se ofrece invitarlo (HU-2.03) */
  const [invitar, setInvitar] = useState<string | null>(null);
  /** Paciente cuyo expediente está abierto */
  const [abierto, setAbierto] = useState<string | null>(null);

  const buscar = async () => {
    if (!email.trim()) return;
    setBuscando(true); setEncontrado(null); setInvitar(null); setAviso({ text: '', ok: false });
    try {
      const r = await ExpedienteService.buscarPacientePorEmail(email.trim(), profesionalUid);
      // Por privacidad, un paciente de otro nutricionista no aparece en la búsqueda
      if (!r) {
        setAviso({ text: 'No hay un paciente disponible con ese correo. Revisa que esté bien escrito y que el paciente se haya registrado en la app; si ya tiene nutricionista, no aparecerá.', ok: false });
        if (EMAIL_VALIDO.test(email.trim())) setInvitar(email.trim().toLowerCase());
      }
      else if (r.yaEsMio) setAviso({ text: 'Este paciente ya está en tu lista.', ok: false });
      else setEncontrado(r.paciente);
    } catch (e: any) {
      setAviso({ text: 'Error en la búsqueda: ' + (e.message ?? ''), ok: false });
    } finally { setBuscando(false); }
  };

  const asociar = async () => {
    if (!encontrado) return;
    setAsociando(true);
    try {
      await ExpedienteService.asociarPaciente(profesionalUid, encontrado);
      setAviso({ text: `✓ ${encontrado.nombre} fue agregado a tus pacientes.`, ok: true });
      setEncontrado(null); setEmail('');
    } catch (e: any) {
      setAviso({ text: 'Error al asociar: ' + (e.message ?? ''), ok: false });
    } finally { setAsociando(false); }
  };

  const altoRiesgo = pacientes.filter(p => p.estado === 'Riesgo' || p.estado === 'Crítico' || p.estado === 'Intervención Requerida').length;

  return (
    <ProShell screen="users" go={go} nombre={nombre}>
      <View style={styles.row}>
        <View><Title>DIRECTORIO DE PACIENTES</Title><Text style={styles.body}>Consulte, filtre y gestione todos los expedientes activos.</Text></View>
      </View>
      <Card>
        <Title dark>AGREGAR PACIENTE</Title>
        <Text style={styles.body}>Busca al paciente por el correo con que se registró en Nutrap.</Text>
        <View style={styles.row}>
          <TextInput value={email} onChangeText={t => { setEmail(t); setEncontrado(null); setInvitar(null); setAviso({ text: '', ok: false }); }} placeholder="paciente@email.com" placeholderTextColor={C.dim} keyboardType="email-address" autoCapitalize="none" style={[styles.input, styles.flex]}/>
          <Button label={buscando ? 'BUSCANDO...' : 'BUSCAR'} onPress={buscar}/>
        </View>
        {encontrado && (
          <View style={styles.meal}>
            <View style={styles.row}>
              <View><Text style={styles.cardTitle}>{encontrado.nombre}</Text><Text style={styles.body}>{encontrado.email} · Pendiente de asociación</Text></View>
              <Button label={asociando ? 'ASOCIANDO...' : 'ASOCIAR COMO MI PACIENTE'} onPress={asociar}/>
            </View>
          </View>
        )}
        <Aviso text={aviso.text} ok={aviso.ok}/>
        {invitar && (
          <View style={styles.meal}>
            <View style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle}>¿Aún no tiene cuenta?</Text>
                <Text style={styles.body}>Envíale una invitación desde tu correo con los pasos para descargar la app y registrarse con {invitar}.</Text>
              </View>
              <Button label="ENVIAR INVITACIÓN" ghost onPress={() => Linking.openURL(enlaceInvitacion(invitar, nombre))}/>
            </View>
          </View>
        )}
      </Card>
      <View style={styles.proGrid}><Stat label="TOTAL ACTIVOS" value={String(pacientes.length)}/><Stat label="ALTO RIESGO" value={String(altoRiesgo)}/></View>
      <Card>
        {loading ? <ActivityIndicator color={C.lime}/> : pacientes.map(p => {
          const imc = calcularImc(p.peso, p.altura);
          return (
            <View key={p.uid}>
              <View style={styles.tableRow}>
                <View style={{ flex: 1, minWidth: 0 }}><Text style={styles.cardTitle}>{p.nombre}</Text><Text style={styles.body}>{p.email}</Text></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.body}>{p.estado}</Text>
                  <Text style={styles.body}>
                    Hoy: {kcalDeHoy(p)} / {p.caloriasObjetivo} kcal{p.peso ? ` · ${p.peso} kg` : ''}{imc ? ` · IMC ${String(imc).replace('.', ',')}` : ''}
                  </Text>
                </View>
                <Text style={[styles.tableValue, { minWidth: 80, textAlign: 'right' }, p.estado !== 'Onboarding' && p.adherencia < 60 && { color: C.red }]}>
                  {p.estado === 'Onboarding' ? 'SIN DATOS' : `${p.adherencia}%`}
                </Text>
                <Button label={abierto === p.uid ? 'OCULTAR' : 'EXPEDIENTE'} ghost onPress={() => setAbierto(a => (a === p.uid ? null : p.uid))}/>
              </View>
              {abierto === p.uid && <EditorExpediente key={p.uid} paciente={p} onCerrar={() => setAbierto(null)}/>}
            </View>
          );
        })}
        {!loading && pacientes.length === 0 && <Text style={styles.body}>Aún no tienes pacientes. Usa el buscador para agregar el primero.</Text>}
      </Card>
    </ProShell>
  );
}
