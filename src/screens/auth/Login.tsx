// Login — ambas plataformas
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { C, styles } from '../../constants/theme';
import { toque } from '../mobile/ui';
import { Card, Button, Brand } from '../../components';
import { AuthService } from '../../services/authService';
import type { UserProfile } from '../../types/models';
import { ES_WEB, Aviso, ROL_DE_PLATAFORMA, MENSAJE_PLATAFORMA_INCORRECTA } from '../shared';

export function Login({ onLogin, goRegister, aviso }: {
  onLogin: (p: UserProfile) => void;
  goRegister: () => void;
  /** Mensaje que viene desde App (p. ej., sesión restaurada en la plataforma equivocada) */
  aviso?: string;
}) {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) { setError('Ingresa tu correo y contraseña.'); return; }
    setLoading(true); setError('');
    try {
      onLogin(await AuthService.login(email.trim(), password, ROL_DE_PLATAFORMA));
    } catch (e: any) {
      if (e.code === 'nutrap/plataforma-incorrecta') setError(MENSAJE_PLATAFORMA_INCORRECTA);
      // Mensaje genérico: no revela si el correo existe (TC-FUNC-13, paso 4)
      else if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(e.code)) setError('Correo o contraseña incorrectos.');
      else if (e.code === 'auth/too-many-requests') setError('Demasiados intentos. Espera unos minutos.');
      else setError(e.message ?? 'Error al iniciar sesión.');
    } finally { setLoading(false); }
  };

  return (
    <View style={styles.welcome}>
      <View style={styles.welcomeGlow}/>
      <Brand/>
      <Text style={styles.welcomeTitle}>TU NUTRICIÓN,{`\n`}EN MOVIMIENTO.</Text>
      <Text style={[styles.eyebrow, { alignSelf: 'stretch' }]}>{ES_WEB ? 'PORTAL PROFESIONAL' : 'APP DEL PACIENTE'}</Text>
      <Card style={{ alignSelf: 'stretch' }}>
        <Text style={styles.cardLabel}>CORREO ELECTRÓNICO</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="tu@email.com" placeholderTextColor={C.dim} keyboardType="email-address" autoCapitalize="none" autoComplete="email" accessibilityLabel="Correo electrónico" style={styles.input}/>
        <Text style={styles.cardLabel}>CONTRASEÑA</Text>
        <TextInput value={password} onChangeText={setPassword} placeholder="••••••••" placeholderTextColor={C.dim} secureTextEntry autoComplete="current-password" accessibilityLabel="Contraseña" style={styles.input}/>
        <Aviso text={error || aviso || ''}/>
        <Button label={loading ? 'INICIANDO SESIÓN...' : 'ENTRAR'} onPress={handleLogin}/>
      </Card>
      <Pressable onPress={goRegister} hitSlop={toque(16, 220)} accessibilityRole="link"><Text style={styles.proLink}>¿NO TIENES CUENTA? REGISTRARSE</Text></Pressable>
    </View>
  );
}
