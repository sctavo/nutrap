// App móvil — scanner de alimentos
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { C } from '../../constants/theme';
import type { Screen } from '../../types';
import type { UserProfile } from '../../types/models';
import { FoodRepository } from '../../services/foodRepository';
import { ConsumoService } from '../../services/firestoreService';
import { m, Header, BottomNav, toque } from './ui';
import { useConsumoHoy } from './useConsumoHoy';
import { FormularioAlimento } from './FormularioAlimento';
import { CatalogoNoDisponibleError } from '../../services/openFoodFactsService';
import { medir, registrarMetrica } from '../../services/metricas';

/** RNF-05: la cámara se apaga tras 30 s sin escanear, para ahorrar batería y CPU */
const CAMARA_INACTIVA_MS = 30_000;

const s = StyleSheet.create({
  camara:   { height: 340, borderRadius: 12, overflow: 'hidden', backgroundColor: '#101010', alignItems: 'center', justifyContent: 'center' },
  pill:     { position: 'absolute', top: 14, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20 },
  pillText: { color: C.white, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  marco:    { width: 230, height: 140 },
  esquina:  { position: 'absolute', width: 26, height: 26, borderColor: C.lime },
  linea:    { position: 'absolute', left: 14, right: 14, top: 69, height: 2, backgroundColor: C.lime },
  linterna: { position: 'absolute', top: 10, right: 10, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  overlay:  { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  manual:   { alignSelf: 'center', width: '80%', marginTop: -36, backgroundColor: C.white, borderRadius: 24, paddingVertical: 13, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  manualTx: { color: '#111', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
});

function MarcoEscaneo() {
  return (
    <View style={s.marco} pointerEvents="none">
      <View style={[s.esquina, { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 6 }]}/>
      <View style={[s.esquina, { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 6 }]}/>
      <View style={[s.esquina, { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 6 }]}/>
      <View style={[s.esquina, { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 6 }]}/>
      <View style={s.linea}/>
    </View>
  );
}

export function Scanner({ go, user }: { go: (s: Screen) => void; user: UserProfile }) {
  const [permission, requestPermission] = useCameraPermissions();
  const consumo = useConsumoHoy(user.uid);
  const sinCamara = Platform.OS === 'web';

  const [torch, setTorch]       = useState(false);
  const [scanned, setScanned]   = useState(false);
  const [manual, setManual]     = useState(sinCamara);
  const [codigo, setCodigo]     = useState('');
  const [loading, setLoading]   = useState(false);
  const [mensaje, setMensaje]   = useState<{ text: string; ok: boolean } | null>(null);
  /** Código que no se encontró: se precarga en el formulario manual */
  const [codigoManual, setCodigoManual] = useState('');
  /** Cámara apagada por inactividad (RNF-05) y contador que reinicia la cuenta de 30 s */
  const [pausada, setPausada]   = useState(false);
  const [actividad, setActividad] = useState(0);
  const camaraActiva = !sinCamara && !!permission?.granted && !pausada;
  useEffect(() => {
    if (!camaraActiva) return;
    const t = setTimeout(() => { setPausada(true); setTorch(false); }, CAMARA_INACTIVA_MS);
    return () => clearTimeout(t);
  }, [camaraActiva, actividad]);
  const reanudar = () => { setPausada(false); setActividad(a => a + 1); };

  /** `inicio`: instante en que la cámara leyó el código (para medir el escaneo completo) */
  const registrar = async (code: string, inicio?: number) => {
    setLoading(true);
    setMensaje(null);
    try {
      const a = await medir('consulta_producto', () => FoodRepository.getByBarcode(code));
      if (!a) {
        // TC-FUNC-03: inexistente en todas las fuentes → formulario manual con el código precargado
        setCodigoManual(code);
        setManual(true);
        setScanned(false);
        setMensaje({ text: `No encontramos el código ${code}. Ingresa el alimento manualmente.`, ok: false });
        return;
      }
      await medir('guardado_registro', () => ConsumoService.agregarAlimento(user.uid, {
        id: `${a.id}_${Date.now()}`, nombre: a.nombre, calorias: a.calorias,
        proteina: a.proteina, carbohidratos: a.carbohidratos, grasas: a.grasas,
        fuente: a.fuente, timestamp: Date.now(),
      }));
      if (inicio !== undefined) registrarMetrica('escaneo_a_registro', performance.now() - inicio);
      setMensaje({ text: `✓ ${a.nombre} · ${a.calorias} KCAL registrado.`, ok: true });
      setCodigo('');
    } catch (e: any) {
      if (e instanceof CatalogoNoDisponibleError) {
        // Sin red / timeout / servidor caído: mensaje distinto y opción de ingreso manual
        setCodigoManual(code);
        setManual(true);
        setScanned(false);
        setMensaje({ text: 'No se pudo consultar el catálogo. Revisa tu conexión o ingresa el alimento manualmente.', ok: false });
      } else {
        setMensaje({ text: 'No se pudo registrar: ' + (e.message ?? ''), ok: false });
      }
    } finally {
      setLoading(false);
    }
  };

  const onBarcode = async (r: BarcodeScanningResult) => {
    const code = r.data?.trim();
    if (!code || scanned || loading) return;
    setScanned(true);
    setActividad(a => a + 1);
    await registrar(code, performance.now());
  };

  const recientes = [...(consumo?.registros ?? [])].reverse().slice(0, 6);

  const vistaCamara = () => {
    if (sinCamara) return <Text style={m.muted}>La cámara no está disponible aquí. Usa el ingreso manual.</Text>;
    if (!permission) return <ActivityIndicator color={C.lime}/>;
    if (!permission.granted) {
      return (
        <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
          <Text style={[m.label, { textAlign: 'center' }]}>PERMISO DE CÁMARA REQUERIDO</Text>
          <Text style={[m.muted, { textAlign: 'center' }]}>Autoriza la cámara para escanear códigos de barras.</Text>
          <Pressable onPress={requestPermission} style={[m.btnLime, { paddingHorizontal: 20 }]} hitSlop={toque(42)} accessibilityRole="button"><Text style={m.btnLimeText}>CONCEDER PERMISO</Text></Pressable>
        </View>
      );
    }
    if (pausada) {
      return (
        <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
          <Text style={[m.label, { textAlign: 'center' }]}>CÁMARA EN PAUSA</Text>
          <Text style={[m.muted, { textAlign: 'center' }]}>Se apagó tras 30 segundos sin escanear para ahorrar batería.</Text>
          <Pressable onPress={reanudar} style={[m.btnLime, { paddingHorizontal: 20 }]} hitSlop={toque(42)} accessibilityRole="button">
            <Text style={m.btnLimeText}>REANUDAR CÁMARA</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] }}
          onBarcodeScanned={scanned || loading ? undefined : onBarcode}
        />
        <View style={s.pill}><Text style={s.pillText}>ENCUADRA EL CÓDIGO DE BARRAS</Text></View>
        <MarcoEscaneo/>
        <Pressable onPress={() => setTorch(t => !t)} style={[s.linterna, { backgroundColor: torch ? C.lime : 'rgba(0,0,0,0.6)' }]} hitSlop={toque(22, 60)}
          accessibilityRole="switch" accessibilityLabel="Linterna" accessibilityState={{ checked: torch }}>
          <Text style={{ color: torch ? '#000' : C.white, fontSize: 9, fontWeight: '900' }}>{torch ? 'LUZ ON' : 'LUZ OFF'}</Text>
        </Pressable>
        {(loading || scanned) && (
          <View style={s.overlay}>
            {loading
              ? <><ActivityIndicator color={C.lime}/><Text style={m.valueLime}>CONSULTANDO...</Text></>
              : <Pressable onPress={() => { setScanned(false); setMensaje(null); setActividad(a => a + 1); }} style={[m.btnLime, { paddingHorizontal: 24 }]} hitSlop={toque(42)} accessibilityRole="button"><Text style={m.btnLimeText}>ESCANEAR OTRO</Text></Pressable>}
          </View>
        )}
      </>
    );
  };

  return (
    <View style={m.screen}>
      <Header user={user} go={go}/>
      <ScrollView contentContainerStyle={m.content}>
        <View style={s.camara}>{vistaCamara()}</View>

        <Pressable onPress={() => setManual(v => !v)} style={s.manual} hitSlop={toque(44)}
          accessibilityRole="button" accessibilityLabel="Ingreso manual" accessibilityState={{ expanded: manual }}>
          <Text style={{ color: '#111', fontSize: 14 }}>{'⌨︎'}</Text>
          <Text style={s.manualTx}>{manual ? 'OCULTAR INGRESO MANUAL' : 'INGRESO MANUAL'}</Text>
        </Pressable>

        {mensaje && <Text accessibilityLiveRegion="polite" style={{ color: mensaje.ok ? C.lime : C.red, fontSize: 12, fontWeight: '800' }}>{mensaje.text}</Text>}

        {manual && (
          <View style={m.card}>
            <Text style={m.label}>BUSCAR POR CÓDIGO DE BARRAS (EAN / UPC)</Text>
            <TextInput value={codigo} onChangeText={setCodigo} placeholder="Ej: 7801610001053" placeholderTextColor={C.dim} keyboardType="numeric" accessibilityLabel="Código de barras"
              style={{ color: C.white, backgroundColor: C.panel2, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14 }}/>
            <Pressable onPress={() => codigo.trim() && registrar(codigo.trim())} style={m.btnLime} hitSlop={toque(42)} accessibilityRole="button">
              <Text style={m.btnLimeText}>{loading ? 'CONSULTANDO...' : 'BUSCAR Y REGISTRAR'}</Text>
            </Pressable>
          </View>
        )}
        {manual && (
          <FormularioAlimento
            key={codigoManual}
            uid={user.uid}
            codigo={codigoManual}
            onGuardado={texto => { setMensaje({ text: texto, ok: true }); setCodigoManual(''); }}
          />
        )}

        <Text style={m.section}>ESCANEOS RECIENTES</Text>
        {recientes.length === 0 && <Text style={m.dim}>Aún no registras alimentos hoy.</Text>}
        {recientes.map(r => (
          <View key={r.id} style={[m.card, m.row]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={m.label} numberOfLines={1}>{r.nombre.toUpperCase()}</Text>
              <Text style={m.dim}>P {r.proteina}g · C {r.carbohidratos}g · G {r.grasas}g</Text>
            </View>
            <Text style={[m.valueLime, { fontSize: 14 }]}>{r.calorias} KCAL</Text>
          </View>
        ))}
      </ScrollView>
      <BottomNav active="scanner" go={go}/>
    </View>
  );
}
