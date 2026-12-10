/**
 * HU-2.03 · Expediente: validación antropométrica, IMC e invitación
 */
import {
  validarExpediente,
  calcularImc,
  clasificarImc,
  enlaceInvitacion,
  EMAIL_VALIDO,
} from '../../src/domain/expediente';

const base = { peso: '72,5', altura: '168', cintura: '', notas: '  Control inicial  ' };

describe('validarExpediente', () => {
  test('acepta datos válidos, coma decimal y cintura vacía', () => {
    expect(validarExpediente(base)).toEqual({
      ok: true,
      valor: { peso: 72.5, altura: 168, cintura: 0, notas: 'Control inicial' },
    });
  });

  test('peso y talla son obligatorios', () => {
    const r = validarExpediente({ ...base, peso: '', altura: ' ' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.peso).toBe('Campo obligatorio.');
      expect(r.errores.altura).toBe('Campo obligatorio.');
    }
  });

  test.each([
    ['peso', '20', 'Mínimo 25 kg.'],
    ['peso', '350', 'Máximo 300 kg.'],
    ['altura', '1.68', 'Mínimo 100 cm.'], // típico error: metros en vez de cm
    ['altura', '260', 'Máximo 250 cm.'],
    ['cintura', '30', 'Mínimo 40 cm.'],
    ['peso', '-70', 'No puede ser negativo.'],
    ['peso', 'setenta', 'Debe ser un número (usa coma o punto para decimales).'],
  ])('%s = %p → %s', (campo, valor, mensaje) => {
    const r = validarExpediente({ ...base, [campo]: valor });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores[campo as keyof typeof r.errores]).toBe(mensaje);
  });

  test('notas de más de 500 caracteres', () => {
    const r = validarExpediente({ ...base, notas: 'a'.repeat(501) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.notas).toMatch(/Máximo 500/);
  });
});

describe('IMC', () => {
  test.each([
    [72.5, 168, 25.7],
    [60, 170, 20.8],
    [100, 180, 30.9],
  ])('%p kg y %p cm → %p', (p, a, imc) => expect(calcularImc(p, a)).toBe(imc));

  test('sin datos no inventa un IMC', () => {
    expect(calcularImc(0, 170)).toBeNull();
    expect(calcularImc(70, 0)).toBeNull();
  });

  test.each([
    [18.4, 'Bajo peso'],
    [18.5, 'Normal'],
    [24.9, 'Normal'],
    [25, 'Sobrepeso'],
    [29.9, 'Sobrepeso'],
    [30, 'Obesidad'],
  ])('%p → %s', (imc, clase) => expect(clasificarImc(imc)).toBe(clase));
});

describe('invitación por correo', () => {
  test('arma un mailto con asunto y cuerpo codificados', () => {
    const url = enlaceInvitacion('ana.perez@mail.cl', 'Luis Silvestre');
    expect(url.startsWith('mailto:ana.perez%40mail.cl?subject=')).toBe(true);
    const cuerpo = decodeURIComponent(url.split('&body=')[1]);
    expect(cuerpo).toContain('Soy Luis Silvestre');
    expect(cuerpo).toContain('(ana.perez@mail.cl)');
  });

  test.each([
    ['ana@mail.cl', true],
    ['ana@mail', false],
    ['ana mail.cl', false],
    ['', false],
  ])('%p válido: %p', (email, ok) => expect(EMAIL_VALIDO.test(email)).toBe(ok));
});
