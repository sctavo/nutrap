// Portal web — HU-2.03: control antropométrico del paciente
import React, { useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { C, styles } from '../../constants/theme';
import { Button } from '../../components';
import { ExpedienteService } from '../../services/firestoreService';
import { validarExpediente, calcularImc, clasificarImc, type EntradaExpediente, type ErroresExpediente } from '../../domain/expediente';
import type { ExpedientePaciente } from '../../types/models';
import { Aviso } from '../shared';

const texto = (n?: number) => (n ? String(n).replace('.', ',') : '');

function Campo({ etiqueta, valor, onCambio, error, placeholder, ancho }: {
  etiqueta: string; valor: string; onCambio: (t: string) => void; error?: string; placeholder: string; ancho?: number;
}) {
  return (
    <View style={[styles.field, ancho ? { flex: 0, width: ancho } : null]}>
      <Text style={styles.cardLabel}>{etiqueta}</Text>
      <TextInput value={valor} onChangeText={onCambio} placeholder={placeholder} placeholderTextColor={C.dim}
        keyboardType="decimal-pad" accessibilityLabel={etiqueta}
        style={[styles.input, !!error && { borderColor: C.red }]}/>
      {!!error && <Text style={{ color: C.red, fontSize: 11 }}>{error}</Text>}
    </View>
  );
}

export function EditorExpediente({ paciente, onCerrar }: { paciente: ExpedientePaciente; onCerrar: () => void }) {
  const [form, setForm] = useState<EntradaExpediente>({
    peso: texto(paciente.peso), altura: texto(paciente.altura), cintura: texto(paciente.cintura), notas: paciente.notas ?? '',
  });
  const [errores, setErrores] = useState<ErroresExpediente>({});
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState({ text: '', ok: false });

  const cambiar = (campo: keyof EntradaExpediente) => (t: string) => {
    setForm(f => ({ ...f, [campo]: t }));
    setErrores(e => ({ ...e, [campo]: undefined }));
    setAviso({ text: '', ok: false });
  };

  // IMC en vivo mientras se escribe (solo si los dos datos son válidos)
  const previa = validarExpediente({ ...form, cintura: '', notas: '' });
  const imc = previa.ok ? calcularImc(previa.valor.peso, previa.valor.altura) : null;

  const guardar = async () => {
    const r = validarExpediente(form);
    if (!r.ok) { setErrores(r.errores); return; }
    setGuardando(true);
    try {
      await ExpedienteService.actualizarAntropometria(paciente.uid, r.valor);
      setAviso({ text: '✓ Expediente actualizado. La adherencia se volvió a calcular.', ok: true });
    } catch (e: any) {
      setAviso({ text: 'No se pudo guardar: ' + (e.message ?? ''), ok: false });
    } finally { setGuardando(false); }
  };

  const historial = (paciente.historialPeso ?? []).slice(-5).reverse();

  return (
    <View style={styles.meal}>
      <View style={styles.row}>
        <Text style={styles.mealTitle}>EXPEDIENTE · {paciente.nombre.toUpperCase()}</Text>
        <Text style={styles.body}>{paciente.antropometriaFecha ? `Último control: ${paciente.antropometriaFecha.split('-').reverse().join('-')}` : 'Sin controles registrados'}</Text>
      </View>

      <View style={[styles.fields, { flexWrap: 'wrap' }]}>
        <Campo etiqueta="PESO (KG)" valor={form.peso} onCambio={cambiar('peso')} error={errores.peso} placeholder="72,5"/>
        <Campo etiqueta="TALLA (CM)" valor={form.altura} onCambio={cambiar('altura')} error={errores.altura} placeholder="168"/>
        <Campo etiqueta="CINTURA (CM) · OPCIONAL" valor={form.cintura} onCambio={cambiar('cintura')} error={errores.cintura} placeholder="80"/>
        <View style={[styles.field, { flex: 0, minWidth: 140 }]}>
          <Text style={styles.cardLabel}>IMC</Text>
          <Text style={[styles.bigNumber, !imc && { color: C.muted }]}>{imc ? String(imc).replace('.', ',') : '—'}</Text>
          <Text style={styles.body}>{imc ? clasificarImc(imc) : 'Ingresa peso y talla'}</Text>
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.cardLabel}>NOTAS DEL CONTROL</Text>
        <TextInput value={form.notas} onChangeText={cambiar('notas')} multiline numberOfLines={3}
          placeholder="Ej: refiere buena tolerancia al plan, aumentar proteína en la cena…" placeholderTextColor={C.dim}
          accessibilityLabel="Notas del control" style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }, !!errores.notas && { borderColor: C.red }]}/>
        {!!errores.notas && <Text style={{ color: C.red, fontSize: 11 }}>{errores.notas}</Text>}
      </View>

      {historial.length > 0 && (
        <Text style={styles.body}>
          Historial de peso: {historial.map(h => `${h.fecha.slice(8)}/${h.fecha.slice(5, 7)} ${String(h.kg).replace('.', ',')} kg`).join(' · ')}
        </Text>
      )}

      <Aviso text={aviso.text} ok={aviso.ok}/>
      <View style={[styles.row, { justifyContent: 'flex-end' }]}>
        <Button label="CERRAR" ghost onPress={onCerrar}/>
        <Button label={guardando ? 'GUARDANDO...' : 'GUARDAR CONTROL'} onPress={guardar} disabled={guardando}/>
      </View>
    </View>
  );
}
