// App móvil — ingreso manual de un alimento (HU-1.02, TC-FUNC-03 y TC-FUNC-04)
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { C } from '../../constants/theme';
import { ConsumoService } from '../../services/firestoreService';
import { FoodRepository } from '../../services/foodRepository';
import { medir } from '../../services/metricas';
import { validarAlimento, type EntradaAlimento, type ErroresAlimento } from '../../domain/validarAlimento';
import { m } from './ui';

const VACIO: EntradaAlimento = { nombre: '', kcal: '', proteina: '', carbohidratos: '', grasas: '' };

const estiloInput = (error?: string) => ({
  color: C.white, backgroundColor: C.panel2, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14,
  borderWidth: 1, borderColor: error ? C.red : C.panel2, minWidth: 0,
});

function Campo({ etiqueta, valor, onChange, error, placeholder, numerico = false }: {
  etiqueta: string; valor: string; onChange: (t: string) => void; error?: string; placeholder: string; numerico?: boolean;
}) {
  return (
    <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
      <Text style={[m.label, { fontSize: 9 }]}>{etiqueta}</Text>
      <TextInput
        value={valor}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={C.dim}
        keyboardType={numerico ? 'decimal-pad' : 'default'}
        accessibilityLabel={etiqueta}
        style={estiloInput(error)}
      />
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: C.red, fontSize: 10, fontWeight: '700' }}>{error}</Text>}
    </View>
  );
}

/**
 * Formulario para registrar un alimento a mano. Si `codigo` viene informado
 * (producto no encontrado al escanear), se muestra precargado y el alimento
 * queda en caché: al volver a escanear ese código se reconoce.
 */
export function FormularioAlimento({ uid, codigo = '', onGuardado }: {
  uid: string; codigo?: string; onGuardado: (texto: string) => void;
}) {
  const [entrada, setEntrada] = useState<EntradaAlimento>(VACIO);
  const [errores, setErrores] = useState<ErroresAlimento>({});
  const [guardando, setGuardando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState('');

  const set = (k: keyof EntradaAlimento) => (t: string) => {
    setEntrada(e => ({ ...e, [k]: t }));
    if (errores[k]) setErrores(er => ({ ...er, [k]: undefined }));
  };

  const guardar = async () => {
    const r = validarAlimento(entrada);
    if (!r.ok) { setErrores(r.errores); return; }   // no se persiste nada
    setGuardando(true); setErrorGeneral('');
    try {
      const id = codigo ? codigo.trim() : `manual_${Date.now()}`;
      await medir('guardado_registro', () =>
        ConsumoService.agregarAlimento(uid, { id: `${id}_${Date.now()}`, ...r.valor, fuente: 'Manual', timestamp: Date.now() }));
      if (codigo) FoodRepository.saveManual({ id: codigo.trim(), ...r.valor, fuente: 'Manual' });
      setEntrada(VACIO);
      onGuardado(`✓ ${r.valor.nombre} · ${r.valor.calorias} KCAL registrado.`);
    } catch (e: any) {
      setErrorGeneral('No se pudo guardar: ' + (e.message ?? ''));
    } finally { setGuardando(false); }
  };

  return (
    <View style={m.card}>
      <Text style={m.label}>AGREGAR ALIMENTO MANUALMENTE</Text>
      {!!codigo && <Text style={m.dim}>Código de barras: {codigo}</Text>}
      <Campo etiqueta="NOMBRE" valor={entrada.nombre} onChange={set('nombre')} error={errores.nombre} placeholder="Ej: Pechuga de pollo 100 g"/>
      <Campo etiqueta="CALORÍAS (KCAL)" valor={entrada.kcal} onChange={set('kcal')} error={errores.kcal} placeholder="165" numerico/>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Campo etiqueta="PROTEÍNA (G)" valor={entrada.proteina} onChange={set('proteina')} error={errores.proteina} placeholder="0" numerico/>
        <Campo etiqueta="CARBOS (G)" valor={entrada.carbohidratos} onChange={set('carbohidratos')} error={errores.carbohidratos} placeholder="0" numerico/>
        <Campo etiqueta="GRASAS (G)" valor={entrada.grasas} onChange={set('grasas')} error={errores.grasas} placeholder="0" numerico/>
      </View>
      <Pressable onPress={guardar} disabled={guardando} accessibilityRole="button" style={[m.btnLime, { opacity: guardando ? 0.6 : 1 }]}>
        <Text style={m.btnLimeText}>{guardando ? 'GUARDANDO...' : 'AGREGAR ALIMENTO'}</Text>
      </Pressable>
      {!!errorGeneral && <Text style={{ color: C.red, fontSize: 11, fontWeight: '700' }}>{errorGeneral}</Text>}
    </View>
  );
}
