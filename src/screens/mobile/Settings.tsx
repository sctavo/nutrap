// App móvil — configuración
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, Switch, Pressable } from 'react-native';
import { C } from '../../constants/theme';
import type { Screen } from '../../types';
import type { UserProfile } from '../../types/models';
import { m, Header, BottomNav } from './ui';
import { resumenMetricas, escucharMetricas } from '../../services/metricas';
import { formatoMs } from '../../domain/metricas';

/** Opciones que todavía no están implementadas: se muestran deshabilitadas para no engañar al usuario */
const interruptor = (value: boolean, etiqueta: string) => (
  <Switch value={value} disabled accessibilityLabel={`${etiqueta}, disponible próximamente`} accessibilityState={{ disabled: true }}
    trackColor={{ true: C.lime, false: C.panel2 }} thumbColor={value ? C.bg : C.muted} style={{ opacity: 0.4 }}/>
);

const proximamente = <Text style={[m.dim, { color: C.muted }]}>Próximamente</Text>;

export function Settings({ go, user, onLogout }: { go: (s: Screen) => void; user: UserProfile; onLogout: () => Promise<void> }) {
  // Se vuelve a dibujar cada vez que se registra una medición nueva
  const [, setVersion] = useState(0);
  useEffect(() => escucharMetricas(() => setVersion(v => v + 1)), []);
  const metricas = resumenMetricas();

  return (
    <View style={m.screen}>
      <Header user={user} go={go}/>
      <ScrollView contentContainerStyle={m.content}>
        <Text style={m.title}>CONFIGURACIÓN</Text>

        <Text style={m.sectionLime}>APARIENCIA</Text>
        <View style={[m.card, m.row, { paddingVertical: 10 }]}>
          <View style={{ gap: 2 }}>
            <Text style={m.label}>MODO OSCURO / CLARO</Text>
            {proximamente}
          </View>
          {interruptor(true, 'Modo claro')}
        </View>

        <Text style={m.sectionMuted}>PREFERENCIAS</Text>
        <View style={[m.card, { paddingVertical: 2, gap: 0 }]}>
          <View style={m.rowLine}>
            <View style={{ gap: 2 }}>
              <Text style={m.labelSm}>Notificaciones push</Text>
              {proximamente}
            </View>
            {interruptor(false, 'Notificaciones push')}
          </View>
          <View style={m.rowLine}>
            <Text style={m.labelSm}>Unidades de medida</Text>
            <Text style={m.valueLime}>MÉTRICO (KG)</Text>
          </View>
          <View style={[m.rowLine, { borderBottomWidth: 0 }]}>
            <Text style={m.labelSm}>Idioma</Text>
            <Text style={m.muted}>Español</Text>
          </View>
        </View>

        <Text style={m.sectionMuted}>RENDIMIENTO (ESTA SESIÓN)</Text>
        <View style={[m.card, { paddingVertical: 2, gap: 0 }]}>
          {metricas.map(({ nombre, descripcion, resumen: r }, i) => (
            <View key={nombre} style={[m.rowLine, i === metricas.length - 1 && { borderBottomWidth: 0 }, { alignItems: 'flex-start' }]}
              accessible accessibilityLabel={`${descripcion}: ${r.n ? `mediana ${formatoMs(r.p50)}, percentil 95 ${formatoMs(r.p95)}, ${r.n} mediciones, ${r.errores} errores` : 'sin mediciones'}`}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={m.labelSm}>{descripcion}</Text>
                <Text style={[m.dim, { color: C.muted }]}>{r.n ? `${r.n} ${r.n === 1 ? 'medición' : 'mediciones'} · máx ${formatoMs(r.max)}${r.errores ? ` · ${r.errores} con error` : ''}` : 'Sin mediciones aún'}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={m.valueLime}>{formatoMs(r.p50)}</Text>
                <Text style={[m.dim, { color: C.muted }]}>p95 {formatoMs(r.p95)}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={m.sectionMuted}>SOPORTE</Text>
        <View style={m.card}>
          <View style={m.row}>
            <Text style={m.labelSm}>NutriTrack Pro</Text>
            <Text style={m.muted}>v2.4.1</Text>
          </View>
          <Text style={m.dim}>Desarrollado bajo estándares urbanos industriales de alto rendimiento. Todos los derechos reservados.</Text>
        </View>

        <Pressable onPress={onLogout} style={[m.btnGhost, { marginTop: 8 }]} accessibilityRole="button" accessibilityLabel="Cerrar sesión">
          <Text style={m.btnGhostText}>CERRAR SESIÓN</Text>
        </Pressable>
      </ScrollView>
      <BottomNav go={go}/>
    </View>
  );
}
