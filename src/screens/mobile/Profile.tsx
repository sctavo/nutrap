// App móvil — perfil del paciente
import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput } from 'react-native';
import { C } from '../../constants/theme';
import type { Screen } from '../../types';
import type { UserProfile } from '../../types/models';
import { m, Header, BottomNav, KcalRing, iniciales, toque } from './ui';
import { PerfilService } from '../../services/firestoreService';
import { useConsumoHoy, META_REFERENCIA } from './useConsumoHoy';

function Stat({ label, value, destacado = false }: { label: string; value: string; destacado?: boolean }) {
  return (
    <View style={[m.card, { flex: 1, padding: 10, gap: 6, borderWidth: 1, borderColor: destacado ? C.lime : C.panel }]}>
      <Text style={{ color: C.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.6 }}>{label}</Text>
      <Text style={{ color: C.white, fontSize: 15, fontWeight: '900' }}>{value}</Text>
    </View>
  );
}

function EditarNombre({ user, onCerrar }: { user: UserProfile; onCerrar: () => void }) {
  const [nombre, setNombre] = useState(user.nombre);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    const limpio = nombre.trim().replace(/\s+/g, ' ');
    if (limpio.length < 2) { setError('Escribe tu nombre (mínimo 2 letras).'); return; }
    if (limpio.length > 80) { setError('Máximo 80 caracteres.'); return; }
    setGuardando(true);
    try {
      await PerfilService.actualizarNombre(user.uid, limpio);
      onCerrar();
    } catch (e: any) {
      setError('No se pudo guardar: ' + (e.message ?? ''));
    } finally { setGuardando(false); }
  };

  return (
    <View style={m.card}>
      <Text style={m.label}>EDITAR PERFIL</Text>
      <Text style={m.muted}>Nombre</Text>
      <TextInput value={nombre} onChangeText={t => { setNombre(t); setError(''); }} maxLength={80} autoCapitalize="words"
        accessibilityLabel="Nombre" style={[m.input, !!error && { borderColor: C.red }]}/>
      <Text style={[m.dim, { color: C.muted }]}>El correo no se puede cambiar. Tu peso lo registras en la pantalla de inicio.</Text>
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: C.red, fontSize: 12 }}>{error}</Text>}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <Pressable onPress={onCerrar} style={[m.btnGhost, { flex: 1 }]} hitSlop={toque(42)} accessibilityRole="button">
          <Text style={m.btnGhostText}>CANCELAR</Text>
        </Pressable>
        <Pressable onPress={guardar} disabled={guardando} style={[m.btnLime, { flex: 2, opacity: guardando ? 0.6 : 1 }]} hitSlop={toque(42)}
          accessibilityRole="button" accessibilityState={{ disabled: guardando }}>
          <Text style={m.btnLimeText}>{guardando ? 'GUARDANDO...' : 'GUARDAR'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function Profile({ go, user }: { go: (s: Screen) => void; user: UserProfile }) {
  const [editando, setEditando] = useState(false);
  const consumo = useConsumoHoy(user.uid);
  const meta = user.meta ?? META_REFERENCIA;
  const kcal = consumo?.totalCalorias ?? 0;
  const pct = Math.round((kcal / meta.caloriasObjetivo) * 100);

  return (
    <View style={m.screen}>
      <Header user={user} go={go}/>
      <ScrollView contentContainerStyle={m.content}>
        <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: C.lime, backgroundColor: C.panel2, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
            <Text style={{ color: C.white, fontSize: 30, fontWeight: '900' }}>{iniciales(user.nombre)}</Text>
          </View>
          <Text style={m.title}>{user.nombre.toUpperCase()}</Text>
          <Text style={m.dim}>{user.email}</Text>
          {!!user.pesoActual && <Text style={m.muted}>Peso actual: {String(user.pesoActual).replace('.', ',')} kg</Text>}
        </View>

        {editando && <EditarNombre user={user} onCerrar={() => setEditando(false)}/>}

        <View style={[m.card, { paddingBottom: 22 }]}>
          <View style={m.row}>
            <Text style={m.label}>MI META DIARIA</Text>
            <Text style={[m.valueLime, { fontSize: 9 }]}>{pct}% COMPLETADO</Text>
          </View>
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <KcalRing value={kcal} meta={meta.caloriasObjetivo} size={170} compacto/>
          </View>
        </View>

        <Text style={m.sectionMuted}>ESTADÍSTICAS CLAVE</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat label="PROTEÍNA META" value={`${meta.proteinaObjetivo} G`}/>
          <Stat label="CARBS META"    value={`${meta.carbohidratosObjetivo} G`} destacado/>
          <Stat label="GRASAS META"   value={`${meta.grasasObjetivo} G`}/>
        </View>

        {!editando && (
          <Pressable onPress={() => setEditando(true)} style={[m.btnLime, { marginTop: 4 }]} accessibilityRole="button">
            <Text style={m.btnLimeText}>EDITAR PERFIL</Text>
          </Pressable>
        )}
      </ScrollView>
      <BottomNav go={go}/>
    </View>
  );
}
